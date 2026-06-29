module.exports = (sequelize, DataTypes) => {
  const AttendanceSummary = sequelize.define('AttendanceSummary', {
    tenant_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    session_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    class_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    student_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    working_days: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    present_days: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    leave_days: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0
    },
    source_type: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    remarks: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    created_by: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    updated_by: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  }, {
    tableName: 'attendance_summaries',
    underscored: true,
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return AttendanceSummary;
};
