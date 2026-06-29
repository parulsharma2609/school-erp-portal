module.exports = (sequelize, DataTypes) => {
  const UserERPAccess = sequelize.define('UserERPAccess', {
    tenant_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    user_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    module_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    granted_by: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: true
    },
    permissions: {
      type: DataTypes.JSON,
      allowNull: false,
      defaultValue: []
    }
  }, {
    tableName: 'user_erp_access',
    underscored: true,
    indexes: [
      {
        name: 'uq_tenant_user_module',
        unique: true,
        fields: ['tenant_id', 'user_id', 'module_id']
      }
    ]
  });

  UserERPAccess.associate = function(models) {
    if (models.Tenant) {
      UserERPAccess.belongsTo(models.Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
    }
    if (models.User) {
      UserERPAccess.belongsTo(models.User, { foreignKey: 'user_id', onDelete: 'CASCADE' });
      UserERPAccess.belongsTo(models.User, { as: 'Granter', foreignKey: 'granted_by', onDelete: 'SET NULL' });
    }
    if (models.ERPModule) {
      UserERPAccess.belongsTo(models.ERPModule, { foreignKey: 'module_id', onDelete: 'CASCADE' });
    }
  };

  return UserERPAccess;
};
