lucide.createIcons();
const sections = [...document.querySelectorAll('.information details')];
document.getElementById('expand-all').addEventListener('click', () => {
  const shouldOpen = sections.some(section => !section.open);
  sections.forEach(section => { section.open = shouldOpen; });
  document.getElementById('expand-label').textContent = shouldOpen ? 'Collapse all' : 'Expand all';
});
document.getElementById('print-information').addEventListener('click', () => {
  sections.forEach(section => { section.open = true; });
  window.print();
});
document.querySelectorAll('a[href^="#"]').forEach(link => {
  link.addEventListener('click', () => {
    const target = document.getElementById(link.hash.slice(1));
    if (!target) return;
    const section = target.closest('details');
    if (section) section.open = true;
  });
});
