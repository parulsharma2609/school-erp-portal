module.exports = (sequelize, DataTypes) => {
  const CertificateIssues = sequelize.define('CertificateIssues', {
    tenant_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    certificate_number: {
      type: DataTypes.STRING(100),
      allowNull: false
    },
    certificate_type: {
      type: DataTypes.STRING(50),
      allowNull: false
    },
    layout_type: {
      type: DataTypes.STRING(20),
      allowNull: false
    },
    student_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    teacher_id: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    session_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    created_by: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    issued_by: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    issue_date: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW
    },
    pdf_url: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    verification_hash: {
      type: DataTypes.STRING(64),
      allowNull: false
    },
    serialized_data: {
      type: DataTypes.JSON,
      allowNull: false
    },
    revoked_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: null
    }
  }, {
    tableName: 'certificate_issues',
    underscored: true,
    indexes: [
      {
        unique: true,
        fields: ['tenant_id', 'certificate_number'],
        name: 'uq_tenant_cert_num'
      },
      {
        unique: true,
        fields: ['verification_hash'],
        name: 'uq_cert_hash'
      },
      {
        fields: ['tenant_id', 'student_id'],
        name: 'idx_student'
      },
      {
        fields: ['tenant_id', 'teacher_id'],
        name: 'idx_teacher'
      }
    ]
  });

  CertificateIssues.associate = function(models) {
    if (models.Tenant) {
      CertificateIssues.belongsTo(models.Tenant, { foreignKey: 'tenant_id', onDelete: 'CASCADE' });
    }
    if (models.User) {
      CertificateIssues.belongsTo(models.User, { as: 'Student', foreignKey: 'student_id', onDelete: 'SET NULL' });
      CertificateIssues.belongsTo(models.User, { as: 'Teacher', foreignKey: 'teacher_id', onDelete: 'SET NULL' });
      CertificateIssues.belongsTo(models.User, { as: 'Creator', foreignKey: 'created_by', onDelete: 'RESTRICT' });
      CertificateIssues.belongsTo(models.User, { as: 'Issuer', foreignKey: 'issued_by', onDelete: 'RESTRICT' });
    }
    if (models.AcademicSession) {
      CertificateIssues.belongsTo(models.AcademicSession, { foreignKey: 'session_id', onDelete: 'CASCADE' });
    }
  };

  return CertificateIssues;
};
