async function downloadCSV(button, endpointUrl, filename) {
  if (button.disabled) return;
  
  const originalText = button.innerHTML;
  button.disabled = true;
  button.style.opacity = '0.7';
  button.style.cursor = 'not-allowed';
  button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="spin" style="margin-right: 4px;"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle><path d="M12 2a10 10 0 0 1 10 10"></path></svg> ...';
  
  try {
    const response = await fetch(endpointUrl);
    
    if (!response.ok) throw new Error('Failed to export CSV');
    
    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error('CSV Export Error:', err);
    if (window.showAlertModal) window.showAlertModal({ title: 'Export Error', message: 'Error exporting CSV. Please try again.', type: 'error' });
    else alert('Error exporting CSV. Please try again.');
  } finally {
    button.disabled = false;
    button.style.opacity = '';
    button.style.cursor = '';
    button.innerHTML = originalText;
  }
}