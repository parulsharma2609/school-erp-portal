module.exports = (sequelize, DataTypes) => {
  const CertificateSettings = sequelize.define('CertificateSettings', {
    tenant_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    school_short_code: {
      type: DataTypes.STRING(10),
      allowNull: false
    },
    certificate_number_format: {
      type: DataTypes.STRING(100),
      allowNull: false,
      defaultValue: '{SCHOOL}/{SESSION}/{TYPE}/{SEQ}'
    },
    logo_url: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    signatory1_title: {
      type: DataTypes.STRING(100),
      allowNull: true,
      defaultValue: 'Principal'
    },
    signatory1_signature_url: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    signatory2_title: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    signatory2_signature_url: {
      type: DataTypes.STRING(255),
      allowNull: true
    }
  }, {
    tableName: 'certificate_settings',
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ['tenant_id'],
        name: 'uq_tenant_settings'
      }
    ]
  });

  CertificateSettings.associate = function(models) {
    if (models.Tenant) {
      CertificateSettings.belongsTo(models.Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
    }
  };

  return CertificateSettings;
};
