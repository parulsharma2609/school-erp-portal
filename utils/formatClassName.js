// Returns a clean class label — appends section_name only if not already a suffix of class_name
function formatClassName(cls) {
  if (!cls) return '';
  const cn = (cls.class_name || '').trim();
  const sn = (cls.section_name || '').trim();
  return (sn && cn !== sn && !cn.endsWith(' ' + sn)) ? cn + ' ' + sn : cn;
}
module.exports = formatClassName;
