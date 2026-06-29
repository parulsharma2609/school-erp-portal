module.exports = (sequelize, DataTypes) => {
  const CertificateSequences = sequelize.define('CertificateSequences', {
    tenant_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    session_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    certificate_type: {
      type: DataTypes.STRING(50),
      allowNull: false
    },
    last_sequence: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    }
  }, {
    tableName: 'certificate_sequences',
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ['tenant_id', 'session_id', 'certificate_type'],
        name: 'uq_tenant_seq'
      }
    ]
  });

  CertificateSequences.associate = function(models) {
    if (models.Tenant) {
      CertificateSequences.belongsTo(models.Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
    }
    if (models.AcademicSession) {
      CertificateSequences.belongsTo(models.AcademicSession, { foreignKey: 'session_id', onDelete: 'CASCADE' });
    }
  };

  return CertificateSequences;
};
