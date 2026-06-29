'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class Question extends Model {
    static associate(models) {
      Question.belongsTo(models.User, { foreignKey: 'author_id' });
      Question.belongsTo(models.SubjectMaster, { foreignKey: 'subject_id' });
      Question.hasMany(models.TestQuestion, { foreignKey: 'question_id' });
    }
  }
  Question.init({
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      allowNull: false
    },
    question: { type: DataTypes.TEXT, allowNull: false },
    question_type: {
      type: DataTypes.ENUM('mcq', 'true_false', 'fill_blank', 'numerical', 'assertion_reason', 'match_following'),
      allowNull: false,
      defaultValue: 'mcq'
    },
    option_a: DataTypes.TEXT,
    option_b: DataTypes.TEXT,
    option_c: DataTypes.TEXT,
    option_d: DataTypes.TEXT,
    correct_answer: { type: DataTypes.STRING, allowNull: false },
    explanation: DataTypes.TEXT,
    image_url: DataTypes.TEXT,
    option_a_image_url: DataTypes.TEXT,
    option_b_image_url: DataTypes.TEXT,
    option_c_image_url: DataTypes.TEXT,
    option_d_image_url: DataTypes.TEXT,
    numerical_tolerance: DataTypes.FLOAT,
    numerical_unit: DataTypes.STRING,
    assertion_text: DataTypes.TEXT,
    reason_text: DataTypes.TEXT,
    match_left_json: DataTypes.TEXT,
    match_right_json: DataTypes.TEXT,
    author_id: { type: DataTypes.INTEGER, references: { model: 'users', key: 'id' } },
    subject_id: { type: DataTypes.INTEGER, references: { model: 'subject_masters', key: 'id' } }
  }, {
    sequelize,
    modelName: 'Question',
    tableName: 'questions'
  });
  return Question;
};