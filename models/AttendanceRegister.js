module.exports = (sequelize, DataTypes) => {
  const AttendanceRegister = sequelize.define('AttendanceRegister', {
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
    attendance_date: {
      type: DataTypes.DATEONLY,
      allowNull: false
    },
    attendance_type: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'DAILY'
    },
    attendance_source: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'MANUAL'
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
    tableName: 'attendance_registers',
    underscored: true,
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return AttendanceRegister;
};
