import { COLOR_ACCENT, COLOR_ACCENT_INK, COLOR_ACCENT_LIGHT, COLOR_BG, COLOR_BG_CARD, COLOR_DIVIDER, COLOR_ERROR, COLOR_INK, COLOR_INK_LIGHT, COLOR_INK_MUTED, COLOR_PRIMARY, COLOR_PRIMARY_50, COLOR_PRIMARY_600, COLOR_PRIMARY_700, COLOR_SOFT_GREEN, COLOR_WHITE } from '@/theme/tokens';

// CSS escopado (sob `.vep`) da tela "Escolher plano" — adaptado do mockup
// assinatura/Escolher Plano.html. Não vaza para o resto do app.
export const ESCOLHER_PLANO_CSS = `
.vep{
  --green:${COLOR_PRIMARY}; --green-600:${COLOR_PRIMARY_600}; --green-700:${COLOR_PRIMARY_700}; --green-900:${COLOR_PRIMARY_700};
  --green-50:${COLOR_PRIMARY_50}; --green-100:${COLOR_SOFT_GREEN};
  --gold:${COLOR_ACCENT}; --gold-600:${COLOR_ACCENT_INK}; --gold-light:${COLOR_ACCENT_LIGHT};
  --bg-2:${COLOR_BG}; --card:${COLOR_BG_CARD}; --white:${COLOR_WHITE}; --error:${COLOR_ERROR};
  --ink:${COLOR_INK}; --muted:${COLOR_INK_MUTED}; --ink-light:${COLOR_INK_LIGHT}; --divider:${COLOR_DIVIDER};
  --r-sm:10px; --r-md:14px; --r-lg:20px; --r-xl:28px; --r-pill:999px;
  --sh-xs:0 1px 2px rgba(31,40,34,0.05); --sh-sm:0 2px 8px rgba(31,40,34,0.06);
  --sh-md:0 8px 24px rgba(31,40,34,0.08); --sh-lg:0 20px 48px -12px rgba(31,40,34,0.18);
  --ease:cubic-bezier(0.22,1,0.36,1);
  color:var(--ink); display:block;
}
.vep h2,.vep h3,.vep h4{font-family:'Playfair Display',Georgia,serif;color:var(--green-700);font-weight:600;letter-spacing:-0.01em;margin:0;}
.vep p{margin:0;}
.vep button{font-family:inherit;cursor:pointer;}
.vep ul{list-style:none;padding:0;margin:0;}

.vep .trial{display:flex;align-items:center;gap:16px;background:linear-gradient(120deg in oklch,var(--gold-light),#fff);border:1px solid rgba(199,163,107,0.5);border-radius:var(--r-lg);padding:16px 24px;margin-bottom:32px;box-shadow:var(--sh-xs);}
.vep .trial .ic{width:40px;height:40px;border-radius:11px;background:var(--gold);color:var(--green-900);display:grid;place-items:center;flex:none;}
.vep .trial .ic svg{width:20px;height:20px;}
.vep .trial .t{flex:1;}
.vep .trial .t b{color:var(--green-700);}
.vep .trial .t .s{font-size:13px;color:var(--ink-light);}
.vep .trial .days{font-family:'Playfair Display',serif;font-size:26px;font-weight:700;color:var(--gold-600);line-height:1;text-align:center;}
.vep .trial .days small{display:block;font-size:12px;font-weight:600;color:var(--muted);}

.vep .head-block{text-align:center;max-width:620px;margin:0 auto 8px;}
.vep .head-block .eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--gold-600);margin-bottom:16px;}
.vep .head-block h1{font-size:clamp(28px,3.4vw,40px);line-height:1.08;}
.vep .head-block p{margin-top:12px;color:var(--ink-light);font-size:16px;}

.vep .price-toggle{display:flex;justify-content:center;margin:24px 0 6px;}
.vep .seg{display:inline-flex;background:var(--green-50);border:1px solid var(--divider);border-radius:var(--r-pill);padding:6px;gap:4px;}
.vep .seg button{border:none;background:none;padding:8px 20px;border-radius:var(--r-pill);font-size:14px;font-weight:600;color:var(--muted);transition:all .2s var(--ease);display:flex;align-items:center;gap:8px;}
.vep .seg button.on{background:var(--green);color:#fff;box-shadow:var(--sh-xs);}
.vep .seg .save{background:var(--gold-light);color:var(--gold-600);font-size:11px;font-weight:700;padding:2px 8px;border-radius:var(--r-pill);}
.vep .seg button.on .save{background:rgba(255,255,255,0.2);color:#fff;}

.vep .price-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;margin-top:40px;align-items:stretch;}
.vep .plan{position:relative;background:var(--card);border:1.5px solid var(--divider);border-radius:var(--r-xl);padding:32px 32px;box-shadow:var(--sh-xs);display:flex;flex-direction:column;cursor:pointer;transition:transform .3s var(--ease),box-shadow .3s var(--ease),border-color .25s;}
.vep .plan:hover{transform:translateY(-5px);box-shadow:var(--sh-md);border-color:rgba(199,163,107,0.5);}
.vep .plan.featured{background:linear-gradient(172deg in oklch,#fff,var(--green-50));border-color:var(--green);box-shadow:var(--sh-lg);}
.vep .plan.sel{border-color:var(--green);box-shadow:0 0 0 3px rgba(47,94,70,0.12),var(--sh-md);}
.vep .plan-badge{position:absolute;top:-13px;left:50%;transform:translateX(-50%);background:var(--green);color:#fff;font-size:12px;font-weight:700;padding:6px 16px;border-radius:var(--r-pill);box-shadow:var(--sh-sm);letter-spacing:.03em;}
.vep .plan .ptop{display:flex;align-items:center;justify-content:space-between;}
.vep .plan .pname{font-family:'Playfair Display',serif;font-size:24px;color:var(--green-700);font-weight:600;}
.vep .plan .pcheck{width:24px;height:24px;border-radius:50%;border:2px solid var(--divider);display:grid;place-items:center;transition:border-color .2s,background .2s;}
.vep .plan.sel .pcheck{border-color:var(--green);background:var(--green);}
.vep .plan .pcheck svg{width:13px;height:13px;color:#fff;opacity:0;transition:opacity .2s;}
.vep .plan.sel .pcheck svg{opacity:1;}
.vep .plan .pdesc{font-size:13.5px;color:var(--ink-light);margin-top:6px;min-height:38px;}
.vep .plan .pprice{margin-top:20px;display:flex;align-items:baseline;gap:4px;}
.vep .plan .pprice .cur{font-size:18px;font-weight:700;color:var(--green);}
.vep .plan .pprice .amt{font-family:'Playfair Display',serif;font-size:42px;font-weight:700;color:var(--green-700);line-height:1;}
.vep .plan .pprice .per{font-size:14px;color:var(--muted);}
.vep .plan .pannual{font-size:12.5px;color:var(--muted);margin-top:8px;min-height:18px;}
.vep .plan .pannual b{color:var(--gold-600);}
.vep .plan .select-btn{margin-top:24px;width:100%;display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:600;font-size:14.5px;padding:12px 20px;border-radius:var(--r-pill);border:1px solid var(--divider);background:var(--white);color:var(--green-700);transition:all .2s var(--ease);}
.vep .plan .select-btn:hover{border-color:var(--green);}
.vep .plan.featured .select-btn{background:var(--green);color:#fff;border-color:var(--green);box-shadow:var(--sh-sm);}
.vep .plan.sel .select-btn{background:var(--green);color:#fff;border-color:var(--green);}
.vep .plan ul{margin:24px 0 0;display:grid;gap:12px;}
.vep .plan ul li{display:flex;align-items:flex-start;gap:12px;font-size:14px;color:var(--ink);}
.vep .plan ul li .tk{flex:none;width:19px;height:19px;border-radius:50%;background:var(--green-100);color:var(--green);display:grid;place-items:center;margin-top:1px;}
.vep .plan.featured ul li .tk{background:var(--green);color:#fff;}
.vep .plan ul li .tk svg{width:11px;height:11px;}
.vep .price-note{text-align:center;margin-top:24px;font-size:13.5px;color:var(--muted);}

.vep .sec{margin-top:64px;}
.vep .sec-head{text-align:center;max-width:580px;margin:0 auto 40px;}
.vep .sec-head .eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--gold-600);margin-bottom:12px;}
.vep .sec-head h2{font-size:clamp(24px,2.8vw,32px);line-height:1.12;}
.vep .sec-head p{margin-top:12px;color:var(--ink-light);font-size:16px;}

.vep .pay-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;}
.vep .pay-card{background:var(--card);border:1px solid var(--divider);border-radius:var(--r-lg);padding:24px 24px;box-shadow:var(--sh-xs);transition:transform .3s var(--ease),box-shadow .3s,border-color .25s;}
.vep .pay-card:hover{transform:translateY(-4px);box-shadow:var(--sh-md);border-color:rgba(199,163,107,0.45);}
.vep .pay-card .ph{display:flex;align-items:center;gap:12px;margin-bottom:16px;}
.vep .pay-card .ic{width:46px;height:46px;border-radius:13px;background:var(--green-50);color:var(--green);display:grid;place-items:center;flex:none;}
.vep .pay-card .ic svg{width:22px;height:22px;}
.vep .pay-card h3{font-size:19px;}
.vep .pay-card .badge-fast{font-size:12px;font-weight:700;color:var(--green);background:var(--green-100);padding:4px 8px;border-radius:var(--r-pill);margin-top:4px;display:inline-block;}
.vep .pay-card .badge-fast.gold{color:var(--gold-600);background:var(--gold-light);}
.vep .pay-card p{font-size:14px;color:var(--ink-light);line-height:1.55;}
.vep .pay-card ul{margin:16px 0 0;display:grid;gap:8px;}
.vep .pay-card ul li{display:flex;align-items:center;gap:8px;font-size:13.5px;color:var(--ink);}
.vep .pay-card ul li svg{width:14px;height:14px;color:var(--green);flex:none;}

.vep .steps{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;margin-top:48px;position:relative;}
.vep .step{background:var(--white);border:1px solid var(--divider);border-radius:var(--r-lg);padding:24px 24px;box-shadow:var(--sh-xs);position:relative;}
.vep .step .num{width:38px;height:38px;border-radius:50%;background:var(--green);color:#fff;display:grid;place-items:center;font-family:'Playfair Display',serif;font-weight:700;font-size:17px;box-shadow:var(--sh-sm);margin-bottom:16px;}
.vep .step h4{font-size:16px;}
.vep .step p{font-size:13px;color:var(--ink-light);margin-top:8px;line-height:1.5;}
.vep .step .arrow{position:absolute;right:-14px;top:42px;color:var(--gold);z-index:2;background:var(--bg-2);border-radius:50%;}
.vep .step .arrow svg{width:22px;height:22px;}

.vep .secure-strip{display:flex;align-items:center;justify-content:center;gap:24px;flex-wrap:wrap;margin-top:40px;padding:20px;background:var(--green-50);border:1px solid var(--divider);border-radius:var(--r-lg);}
.vep .secure-strip .item{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;color:var(--green-700);}
.vep .secure-strip .item svg{width:17px;height:17px;color:var(--green);}
.vep .secure-strip .div{width:1px;height:18px;background:var(--divider);}

.vep .cta-bar{position:sticky;bottom:18px;margin-top:48px;background:var(--green-900);border-radius:var(--r-xl);padding:20px 32px;display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap;box-shadow:var(--sh-lg);}
.vep .cta-bar .info{color:#fff;}
.vep .cta-bar .info .lbl{font-size:12px;color:rgba(255,255,255,0.6);font-weight:600;}
.vep .cta-bar .info .val{font-family:'Playfair Display',serif;font-size:22px;font-weight:700;margin-top:4px;}
.vep .cta-bar .info .val span{color:var(--gold-light);font-size:14px;font-family:inherit;font-weight:500;}
.vep .cta-bar .btn{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:16px;height:48px;padding:0 32px;border-radius:12px;background:var(--green);color:#fff;border:none;box-shadow:var(--sh-sm);transition:transform .2s,background .2s,color .2s;}
.vep .cta-bar .btn:hover{transform:translateY(-1px);background:var(--green-600);color:#fff;}
.vep .cta-bar .btn svg{width:17px;height:17px;}
.vep .cta-bar .btn[disabled]{opacity:.5;cursor:not-allowed;transform:none;}
.vep .cta-bar .note{font-size:12.5px;color:rgba(255,255,255,0.6);margin-top:4px;}

@media (max-width:1000px){
  .vep .price-grid{grid-template-columns:1fr;max-width:460px;margin-left:auto;margin-right:auto;}
  .vep .pay-grid{grid-template-columns:1fr;}
  .vep .steps{grid-template-columns:1fr 1fr;}
  .vep .step .arrow{display:none;}
}
@media (max-width:720px){
  .vep .steps{grid-template-columns:1fr;}
  .vep .cta-bar{flex-direction:column;align-items:stretch;text-align:center;}
  .vep .cta-bar .btn{justify-content:center;}
  /* regra de espaçamento (DESIGN.md): card 20, lista de cards 12/16 */
  .vep .price-grid,.vep .pay-grid,.vep .steps{gap:16px;}
  .vep .plan,.vep .pay-card,.vep .step{padding:20px;}
  .vep .seg{display:flex;width:100%;}
  .vep .seg button{flex:1;justify-content:center;padding:8px 12px;}
  .vep .cta-bar{padding:20px;}
}
`;
