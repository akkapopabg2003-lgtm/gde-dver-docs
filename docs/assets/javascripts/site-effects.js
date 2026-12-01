// Lightweight motion system for the «Где дверь?» documentation site.
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });
  items.forEach((item, index) => {
    item.style.transitionDelay = `${Math.min(index % 4, 3) * 75}ms`;
    observer.observe(item);
  });
})();
