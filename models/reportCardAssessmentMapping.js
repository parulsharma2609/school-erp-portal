module.exports = (sequelize, DataTypes) => {
  const ReportCardAssessmentMapping = sequelize.define('ReportCardAssessmentMapping', {
    tenant_id: { type: DataTypes.INTEGER, allowNull: false },
    term_id: { type: DataTypes.INTEGER, allowNull: false },
    assessment_type_id: { type: DataTypes.INTEGER, allowNull: false }
  }, {
    tableName: 'report_card_assessment_mappings',
    underscored: true
  });
  
  ReportCardAssessmentMapping.associate = function(models) {
    ReportCardAssessmentMapping.belongsTo(models.ReportCardTerm, { foreignKey: 'term_id' });
    if (models.AssessmentType) {
        ReportCardAssessmentMapping.belongsTo(models.AssessmentType, { foreignKey: 'assessment_type_id' });
    }
  };
  return ReportCardAssessmentMapping;
};