'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('certificate_settings', {
      id: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        autoIncrement: true,
        allowNull: false
      },
      tenant_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: 'tenants',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      school_short_code: {
        type: Sequelize.STRING(10),
        allowNull: false
      },
      certificate_number_format: {
        type: Sequelize.STRING(100),
        allowNull: false,
        defaultValue: '{SCHOOL}/{SESSION}/{TYPE}/{SEQ}'
      },
      logo_url: {
        type: Sequelize.STRING(255),
        allowNull: true
      },
      signatory1_title: {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: 'Principal'
      },
      signatory1_signature_url: {
        type: Sequelize.STRING(255),
        allowNull: true
      },
      signatory2_title: {
        type: Sequelize.STRING(100),
        allowNull: true
      },
      signatory2_signature_url: {
        type: Sequelize.STRING(255),
        allowNull: true
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP')
      }
    });

    await queryInterface.addIndex('certificate_settings', ['tenant_id'], {
      unique: true,
      name: 'uq_tenant_settings'
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.dropTable('certificate_settings');
  }
};
