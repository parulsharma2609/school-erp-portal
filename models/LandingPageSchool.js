module.exports = (sequelize, DataTypes) => {
  const LandingPageSchool = sequelize.define('LandingPageSchool', {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true
    },
    school_name: {
      type: DataTypes.STRING,
      allowNull: false
    },
    school_logo: {
      type: DataTypes.STRING,
      allowNull: true
    },
    school_website: {
      type: DataTypes.STRING,
      allowNull: true
    },
    principal_name: {
      type: DataTypes.STRING,
      allowNull: true
    },
    principal_designation: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    principal_photo: {
      type: DataTypes.STRING,
      allowNull: true
    },
    testimonial: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    display_order: {
      type: DataTypes.INTEGER,
      defaultValue: 0
    },
    is_featured: {
      type: DataTypes.BOOLEAN,
      defaultValue: false
    },
    is_active: {
      type: DataTypes.BOOLEAN,
      defaultValue: true
    }
  }, {
    tableName: 'landing_page_schools',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at'
  });

  return LandingPageSchool;
};