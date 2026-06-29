'use strict';
const { Model } = require('sequelize');

module.exports = (sequelize, DataTypes) => {
  class TestQuestion extends Model {
    static associate(models) {
      TestQuestion.belongsTo(models.Test, { foreignKey: 'test_id' });
      TestQuestion.belongsTo(models.Question, { foreignKey: 'question_id' });
    }
  }
  TestQuestion.init({
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
      allowNull: false
    },
    test_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'tests', key: 'id' } },
    question_id: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'questions', key: 'id' } },
    sort_order: { type: DataTypes.INTEGER, defaultValue: 0 },
    marks: { type: DataTypes.INTEGER, defaultValue: 1 }
  }, {
    sequelize,
    modelName: 'TestQuestion',
    tableName: 'test_questions',
    timestamps: false
  });
  return TestQuestion;
};