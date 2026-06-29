module.exports = (sequelize, DataTypes) => {
  const ReportCardTerm = sequelize.define('ReportCardTerm', {
    tenant_id: { type: DataTypes.INTEGER, allowNull: false },
    term_name: { type: DataTypes.STRING, allowNull: false },
    display_order: { type: DataTypes.INTEGER, defaultValue: 0 },
    is_active: { type: DataTypes.BOOLEAN, defaultValue: true }
  }, {
    tableName: 'report_card_terms',
    underscored: true
  });
  
  ReportCardTerm.associate = function(models) {
    if (models.ReportCardAssessmentMapping) {
        ReportCardTerm.hasMany(models.ReportCardAssessmentMapping, { foreignKey: 'term_id', onDelete: 'CASCADE' });
    }
  };
  return ReportCardTerm;
};