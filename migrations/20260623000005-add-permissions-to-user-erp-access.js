'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // 1. Add permissions column to user_erp_access
    await queryInterface.addColumn('user_erp_access', 'permissions', {
      type: Sequelize.JSON,
      allowNull: false,
      defaultValue: []
    });

    // 2. Perform data migration to consolidated 'certificates' module
    const [modules] = await queryInterface.sequelize.query(
      "SELECT id, module_key FROM erp_modules WHERE module_key LIKE 'certificates%'"
    );

    if (modules.length > 0) {
      // Find or create the base 'certificates' module
      let baseCertModule = modules.find(m => m.module_key === 'certificates');
      if (!baseCertModule) {
        await queryInterface.sequelize.query(
          "INSERT INTO erp_modules (module_key, display_name, is_active, created_at, updated_at) VALUES ('certificates', 'Certificates Management', 1, NOW(), NOW())"
        );
        const [[inserted]] = await queryInterface.sequelize.query(
          "SELECT id FROM erp_modules WHERE module_key = 'certificates'"
        );
        baseCertModule = inserted;
      }

      // Fetch all user access rows related to certificates_*
      const specificModuleIds = modules
        .filter(m => m.module_key !== 'certificates')
        .map(m => m.id);

      if (specificModuleIds.length > 0) {
        const [accessRows] = await queryInterface.sequelize.query(
          `SELECT tenant_id, user_id, module_id, granted_by, expires_at FROM user_erp_access WHERE module_id IN (${specificModuleIds.join(',')})`
        );

        // Group access by user + tenant
        const userAccessMap = {};
        for (const row of accessRows) {
          const key = `${row.tenant_id}_${row.user_id}`;
          if (!userAccessMap[key]) {
            userAccessMap[key] = {
              tenant_id: row.tenant_id,
              user_id: row.user_id,
              granted_by: row.granted_by,
              expires_at: row.expires_at,
              module_ids: []
            };
          }
          userAccessMap[key].module_ids.push(row.module_id);
        }

        // For each user, map their certificates_* access to the permissions array
        for (const key of Object.keys(userAccessMap)) {
          const userAccess = userAccessMap[key];
          const permissionsArray = [];

          for (const modId of userAccess.module_ids) {
            const modObj = modules.find(m => m.id === modId);
            if (modObj) {
              if (modObj.module_key === 'certificates_settings') {
                permissionsArray.push('manage_settings');
              } else {
                // e.g. certificates_bonafide -> issue_bonafide
                const typeSuffix = modObj.module_key.replace('certificates_', '');
                permissionsArray.push(`issue_${typeSuffix}`);
              }
            }
          }

          // Check if there is already a base 'certificates' access row
          const [[existingAccess]] = await queryInterface.sequelize.query(
            `SELECT id FROM user_erp_access WHERE tenant_id = ${userAccess.tenant_id} AND user_id = ${userAccess.user_id} AND module_id = ${baseCertModule.id}`
          );

          if (existingAccess) {
            // Update existing row
            await queryInterface.sequelize.query(
              `UPDATE user_erp_access SET permissions = :permissions WHERE id = ${existingAccess.id}`,
              {
                replacements: { permissions: JSON.stringify(permissionsArray) }
              }
            );
          } else {
            // Create new consolidated row
            await queryInterface.sequelize.query(
              `INSERT INTO user_erp_access (tenant_id, user_id, module_id, granted_by, expires_at, permissions, created_at, updated_at) 
               VALUES (:tenant_id, :user_id, :module_id, :granted_by, :expires_at, :permissions, NOW(), NOW())`,
              {
                replacements: {
                  tenant_id: userAccess.tenant_id,
                  user_id: userAccess.user_id,
                  module_id: baseCertModule.id,
                  granted_by: userAccess.granted_by || null,
                  expires_at: userAccess.expires_at || null,
                  permissions: JSON.stringify(permissionsArray)
                }
              }
            );
          }
        }

        // Delete old user_erp_access entries
        await queryInterface.sequelize.query(
          `DELETE FROM user_erp_access WHERE module_id IN (${specificModuleIds.join(',')})`
        );
      }

      // Delete old erp_modules entries
      await queryInterface.sequelize.query(
        `DELETE FROM erp_modules WHERE module_key LIKE 'certificates_%'`
      );
    }
  },

  down: async (queryInterface, Sequelize) => {
    // Reverting requires recreating specific modules and mapping permissions array back to multiple rows
    // Since down migrations are primarily for rollbacks, we remove the column
    await queryInterface.removeColumn('user_erp_access', 'permissions');
  }
};
