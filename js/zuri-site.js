document.addEventListener('DOMContentLoaded',()=>{
  const els=document.querySelectorAll('.zg-card,.zg-feature,.zg-band,.zg-stat');
  if('IntersectionObserver' in window){
    const io=new IntersectionObserver(entries=>entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('show');io.unobserve(entry.target);}
    }),{threshold:.12});
    els.forEach(el=>{el.classList.add('zg-reveal');io.observe(el);});
  }else{
    els.forEach(el=>el.classList.add('show'));
  }

  // The contact page owns the quote-form submit handler. Keeping a second
  // handler here caused the same enquiry to be posted twice.
  const filters=document.querySelectorAll('[data-fleet-filter]');
  filters.forEach(button=>button.addEventListener('click',()=>{
    filters.forEach(item=>item.classList.remove('active'));
    button.classList.add('active');
    document.querySelectorAll('[data-fleet-type]').forEach(card=>{
      card.hidden=button.dataset.fleetFilter!=='all'&&card.dataset.fleetType!==button.dataset.fleetFilter;
    });
  }));
});
