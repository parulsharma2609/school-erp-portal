module.exports = (sequelize, DataTypes) => {
  const AttendanceEntry = sequelize.define('AttendanceEntry', {
    register_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    student_id: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    student_roll_number: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    status: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'PRESENT'
    },
    status_reason: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    marked_by: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    marked_at: {
      type: DataTypes.DATE,
      allowNull: true,
      defaultValue: DataTypes.NOW
    }
  }, {
    tableName: 'attendance_entries',
    underscored: true,
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return AttendanceEntry;
};
