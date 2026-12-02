// Accessible motion system shared by the homepage and all documentation pages.
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const autoReveal = '.gd-doc-hero, .gd-doc-status, .gd-doc-grid .gd-doc-card, .gd-release-card';
  document.querySelectorAll(autoReveal).forEach((item) => item.classList.add('gd-reveal'));
  const items = document.querySelectorAll('.gd-reveal');
  if (!items.length) return;
  if (reduce || !('IntersectionObserver' in window)) {
    items.forEach((item) => item.classList.add('gd-visible'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('gd-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.1, rootMargin: '0px 0px -28px 0px' });
  items.forEach((item, index) => {
    item.style.transitionDelay = `${Math.min(index % 4, 3) * 65}ms`;
    observer.observe(item);
  });
})();
