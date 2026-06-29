module.exports = (sequelize, DataTypes) => {
  const DemoRequest = sequelize.define('DemoRequest', {
    name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    academy_name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    phone: {
      type: DataTypes.STRING,
      allowNull: false
    },
    email: DataTypes.STRING,
    student_count: DataTypes.STRING,
    message: DataTypes.TEXT,
    status: {
      type: DataTypes.STRING,
      defaultValue: 'new'
    }
  }, {
    tableName: 'demo_requests',
    underscored: true,
    timestamps: true
  });
  return DemoRequest;
};