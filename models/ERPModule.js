module.exports = (sequelize, DataTypes) => {
  const ERPModule = sequelize.define('ERPModule', {
    module_key: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true
    },
    display_name: {
      type: DataTypes.STRING(100),
      allowNull: false
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    }
  }, {
    tableName: 'erp_modules',
    underscored: true
  });

  ERPModule.associate = function(models) {
    if (models.UserERPAccess) {
      ERPModule.hasMany(models.UserERPAccess, { foreignKey: 'module_id', onDelete: 'CASCADE' });
    }
  };

  return ERPModule;
};
