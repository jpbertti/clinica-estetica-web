import { COLOR_ACCENT, COLOR_ACCENT_INK, COLOR_ACCENT_LIGHT, COLOR_BG_CARD, COLOR_DIVIDER, COLOR_ERROR, COLOR_INK, COLOR_INK_LIGHT, COLOR_INK_MUTED, COLOR_PRIMARY, COLOR_PRIMARY_50, COLOR_PRIMARY_600, COLOR_PRIMARY_700, COLOR_SOFT_GREEN, COLOR_WHITE } from '@/theme/tokens';

// CSS escopado (sob `.vas`) da tela de Assinatura — adaptado do mockup
// assinatura/Assinatura.html. Não vaza para o resto do app.
export const ASSINATURA_CSS = `
.vas{
  --green:${COLOR_PRIMARY}; --green-600:${COLOR_PRIMARY_600}; --green-700:${COLOR_PRIMARY_700}; --green-900:${COLOR_PRIMARY_700};
  --green-50:${COLOR_PRIMARY_50}; --green-100:${COLOR_SOFT_GREEN};
  --gold:${COLOR_ACCENT}; --gold-600:${COLOR_ACCENT_INK}; --gold-light:${COLOR_ACCENT_LIGHT};
  --card:${COLOR_BG_CARD}; --white:${COLOR_WHITE}; --error:${COLOR_ERROR};
  --ink:${COLOR_INK}; --muted:${COLOR_INK_MUTED}; --ink-light:${COLOR_INK_LIGHT}; --divider:${COLOR_DIVIDER};
  --r-sm:10px; --r-md:14px; --r-lg:20px; --r-xl:28px; --r-pill:999px;
  --sh-xs:0 1px 2px rgba(31,40,34,0.05); --sh-sm:0 2px 8px rgba(31,40,34,0.06);
  --sh-md:0 8px 24px rgba(31,40,34,0.08); --sh-lg:0 20px 48px -12px rgba(31,40,34,0.18);
  --ease:cubic-bezier(0.22,1,0.36,1);
  color:var(--ink);
}
.vas h2,.vas h3,.vas h4{font-family:'Playfair Display',Georgia,serif;color:var(--green-700);font-weight:600;letter-spacing:-0.01em;margin:0;}
.vas p{margin:0;}
.vas button{font-family:inherit;cursor:pointer;}

.vas .page-head{margin-bottom:24px;}
.vas .page-head .eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:var(--gold-600);margin-bottom:12px;}
.vas .page-head .eyebrow::before{content:"";width:20px;height:1.5px;background:var(--gold);}
.vas .page-head h1{font-size:34px;line-height:1.05;}
.vas .page-head p{margin-top:8px;color:var(--ink-light);font-size:15px;}

.vas .card{background:var(--card);border:1px solid var(--divider);border-radius:var(--r-lg);box-shadow:var(--sh-xs);margin-bottom:24px;}
.vas .card-head{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:24px 24px 0;flex-wrap:wrap;}
.vas .card-head h2{font-size:19px;}
.vas .card-head .sub{font-size:13px;color:var(--ink-light);margin-top:4px;}
.vas .card-head .ico-t{display:flex;align-items:center;gap:12px;}
.vas .card-head .ic{width:38px;height:38px;border-radius:11px;background:var(--green-50);color:var(--green);display:grid;place-items:center;flex:none;}
.vas .card-head .ic svg{width:19px;height:19px;}

.vas .btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;font-weight:600;font-size:16px;line-height:1;height:48px;padding:0 24px;border-radius:12px;border:1px solid transparent;transition:transform .2s var(--ease),box-shadow .2s,background .2s,border-color .2s,color .2s;white-space:nowrap;}
.vas .btn svg{width:16px;height:16px;}
.vas .btn-primary{background:var(--green);color:#fff;box-shadow:var(--sh-sm);}
.vas .btn-primary:hover{background:var(--green-600);transform:translateY(-1px);box-shadow:var(--sh-md);}
.vas .btn-gold{background:#fff;color:var(--green-900);box-shadow:var(--sh-sm);}
.vas .btn-gold:hover{background:var(--green-50);color:var(--green-900);transform:translateY(-1px);}
.vas .btn-ghost{background:var(--white);color:var(--green-700);border-color:var(--divider);}
.vas .btn-ghost:hover{border-color:var(--green);transform:translateY(-1px);box-shadow:var(--sh-xs);}
.vas .btn-light{background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.28);}
.vas .btn-light:hover{background:rgba(255,255,255,0.22);border-color:rgba(255,255,255,0.55);}
.vas .btn-sm{height:36px;padding:0 16px;font-size:14px;margin-top:12px;}
.vas .btn[disabled]{opacity:.5;cursor:not-allowed;transform:none;box-shadow:none;}

.vas .hero-sub{background:linear-gradient(150deg in oklch,var(--green) 0%,var(--green-700) 100%);box-shadow:inset 0 1px 0 rgb(255 255 255/.12),inset 0 0 0 1px rgb(255 255 255/.06),var(--sh-md, 0 8px 24px -12px rgb(0 0 0/.3));border-radius:var(--r-xl);color:#fff;padding:32px 40px;position:relative;overflow:hidden;box-shadow:var(--sh-lg);margin-bottom:24px;}
.vas .hero-sub::before{content:"";position:absolute;top:-150px;right:-80px;width:460px;height:460px;background:radial-gradient(circle in oklch,rgba(199,163,107,0.28),transparent 62%);pointer-events:none;}
.vas .hero-grid{position:relative;z-index:1;display:grid;grid-template-columns:1.1fr 1fr;gap:32px;align-items:center;}
.vas .hero-l .tag{display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.22);border-radius:var(--r-pill);padding:6px 16px;font-size:12px;font-weight:600;}
.vas .hero-l .tag .dot{width:8px;height:8px;border-radius:50%;background:var(--gold);box-shadow:0 0 0 4px rgba(199,163,107,0.25);}
.vas .hero-l .pname{font-family:'Playfair Display',serif;font-size:30px;font-weight:700;color:#fff;margin-top:16px;line-height:1.05;}
.vas .hero-l .pname span{color:var(--gold-light);font-style:italic;}
.vas .hero-l .pdesc{color:rgba(255,255,255,0.78);font-size:14px;margin-top:8px;max-width:380px;}
.vas .hero-price{display:flex;align-items:baseline;gap:6px;margin-top:24px;flex-wrap:wrap;}
.vas .hero-price .cur{font-size:18px;font-weight:700;color:var(--gold-light);}
.vas .hero-price .amt{font-family:'Playfair Display',serif;font-size:46px;font-weight:700;line-height:1;color:#fff;}
.vas .hero-price .per{font-size:14px;color:rgba(255,255,255,0.7);}
.vas .hero-price .yr{font-size:13px;color:rgba(255,255,255,0.62);margin-left:6px;align-self:center;background:rgba(255,255,255,0.1);padding:6px 12px;border-radius:var(--r-pill);}
.vas .hero-r{display:grid;grid-template-columns:1fr 1fr;gap:16px;}
.vas .fact{background:rgba(255,255,255,0.09);border:1px solid rgba(255,255,255,0.16);border-radius:var(--r-md);padding:16px;}
.vas .fact .k{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:600;color:rgba(255,255,255,0.66);}
.vas .fact .k svg{width:13px;height:13px;color:var(--gold-light);}
.vas .fact .v{font-size:16px;font-weight:700;margin-top:8px;color:#fff;}
.vas .fact .s{font-size:12px;color:rgba(255,255,255,0.66);margin-top:2px;}
.vas .hero-actions{grid-column:1 / -1;display:flex;gap:12px;flex-wrap:wrap;margin-top:4px;}

.vas .cols{display:grid;grid-template-columns:1.55fr 1fr;gap:24px;align-items:start;}

.vas .seg{display:inline-flex;background:var(--green-50);border:1px solid var(--divider);border-radius:var(--r-pill);padding:4px;gap:2px;}
.vas .seg button{border:none;background:none;padding:8px 16px;border-radius:var(--r-pill);font-size:13px;font-weight:600;color:var(--muted);transition:all .2s var(--ease);display:flex;align-items:center;gap:8px;}
.vas .seg button.on{background:var(--green);color:#fff;box-shadow:var(--sh-xs);}
.vas .seg .save{background:var(--gold-light);color:var(--gold-600);font-size:11px;font-weight:700;padding:2px 8px;border-radius:var(--r-pill);}
.vas .seg button.on .save{background:rgba(255,255,255,0.2);color:#fff;}

.vas .plans{display:grid;gap:12px;padding:24px 24px 0;}
.vas .plan{position:relative;display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:16px;border:1.5px solid var(--divider);border-radius:var(--r-md);padding:20px 20px;background:var(--white);cursor:pointer;transition:border-color .2s,box-shadow .2s,background .2s;}
.vas .plan:hover{border-color:rgba(47,94,70,0.4);box-shadow:var(--sh-xs);}
.vas .plan.sel{border-color:var(--green);background:linear-gradient(120deg in oklch,#fff,var(--green-50));box-shadow:var(--sh-sm);}
.vas .plan .radio{width:22px;height:22px;border-radius:50%;border:2px solid var(--divider);display:grid;place-items:center;transition:border-color .2s;flex:none;}
.vas .plan.sel .radio{border-color:var(--green);}
.vas .plan .radio span{width:11px;height:11px;border-radius:50%;background:var(--green);transform:scale(0);transition:transform .2s var(--ease);}
.vas .plan.sel .radio span{transform:scale(1);}
.vas .plan .pn{font-family:'Playfair Display',serif;font-size:18px;font-weight:600;color:var(--green-700);display:flex;align-items:center;gap:8px;}
.vas .plan .pc{font-size:13px;color:var(--ink-light);margin-top:4px;}
.vas .plan .pr{text-align:right;}
.vas .plan .pr .amt{font-family:'Playfair Display',serif;font-size:24px;font-weight:700;color:var(--green-700);line-height:1;}
.vas .plan .pr .per{font-size:12px;color:var(--muted);}
.vas .tag-current{font-size:12px;font-weight:700;color:var(--green);background:var(--green-100);padding:4px 8px;border-radius:var(--r-pill);}

.vas .change-foot{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;padding:20px 24px 24px;margin-top:20px;border-top:1px solid var(--divider);}
.vas .change-foot .summ{font-size:14px;color:var(--ink-light);}
.vas .change-foot .summ b{color:var(--green-700);font-weight:700;}
.vas .change-foot .summ .new{color:var(--gold-600);}

.vas .pay-current{margin:20px 24px 0;display:flex;align-items:center;gap:16px;background:var(--white);border:1px solid var(--divider);border-radius:var(--r-md);padding:16px 20px;}
.vas .brand-card{width:48px;height:32px;border-radius:7px;background:linear-gradient(135deg in oklch,#1a2b6b,#3454c4);position:relative;flex:none;box-shadow:var(--sh-xs);}
.vas .brand-card::after{content:"";position:absolute;right:6px;bottom:6px;width:16px;height:11px;border-radius:50%;background:#f0a02e;opacity:.92;box-shadow:-7px 0 0 #e74c3c;}
.vas .pay-current .pi{flex:1;min-width:0;}
.vas .pay-current .pi .t{font-size:14.5px;font-weight:700;color:var(--ink);}
.vas .pay-current .pi .s{font-size:12.5px;color:var(--muted);margin-top:1px;letter-spacing:.04em;}
.vas .pay-current .ok{font-size:11px;font-weight:700;color:var(--green);background:var(--green-100);padding:4px 12px;border-radius:var(--r-pill);}
.vas .pay-next{margin:12px 24px 0;font-size:13px;color:var(--ink-light);}
.vas .pay-next b{color:var(--green-700);}

.vas .pay-methods{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:20px 24px 0;}
.vas .pm{border:1.5px solid var(--divider);background:var(--white);border-radius:var(--r-md);padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:8px;color:var(--green-700);font-weight:600;font-size:13px;transition:all .2s;}
.vas .pm svg{width:20px;height:20px;}
.vas .pm.on{border-color:var(--green);background:var(--green-50);box-shadow:var(--sh-xs);}
.vas .pm:not(.on){color:var(--muted);}

.vas .pay-body{padding:20px 24px 24px;}
.vas .field{margin-bottom:12px;}
.vas .field .lbl{font-size:12px;font-weight:600;color:var(--muted);margin-bottom:8px;display:block;}
.vas .inp{width:100%;height:48px;border:1px solid var(--divider);background:var(--white);border-radius:12px;padding:0 16px;font-family:inherit;font-size:16px;color:var(--ink);transition:border-color .2s,box-shadow .2s;}
.vas .inp:focus{outline:none;border-color:var(--green);box-shadow:0 0 0 3px rgba(47,94,70,0.15);}
.vas .inp::placeholder{color:var(--ink-light);}
.vas .field-row{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.vas .pix-box,.vas .boleto-box{text-align:center;padding:8px 0 4px;display:flex;flex-direction:column;align-items:center;}
.vas .pix-box .qr{width:140px;height:140px;margin:6px auto 16px;border-radius:var(--r-md);border:1px solid var(--divider);background-image:repeating-conic-gradient(var(--green-900) 0% 25%,#fff 0% 50%);background-size:14px 14px;box-shadow:var(--sh-xs);}
.vas .pix-box .qr-img{width:160px;height:160px;object-fit:contain;border-radius:var(--r-md);border:1px solid var(--divider);background:#fff;padding:6px;margin:6px auto 12px;}
.vas .pix-code{max-height:96px;overflow:auto;word-break:break-all;width:100%;text-align:left;font-size:12px;background:rgba(47,94,70,0.04);border-radius:10px;padding:12px;color:rgba(0,0,0,0.7);}
.vas .pix-box p,.vas .boleto-box p{font-size:13.5px;color:var(--ink-light);max-width:300px;margin:0 auto;}
.vas .boleto-box .ic{width:54px;height:54px;border-radius:14px;background:var(--green-50);color:var(--green);display:grid;place-items:center;margin:6px auto 16px;}
.vas .boleto-box .ic svg{width:26px;height:26px;}
.vas .secure{display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;color:var(--muted);margin-top:16px;}
.vas .secure svg{width:14px;height:14px;color:var(--green);}

.vas .tbl{width:100%;border-collapse:collapse;margin-top:4px;}
.vas .tbl thead th{font-size:12px;font-weight:600;color:var(--muted);text-align:left;padding:12px 24px;border-bottom:1px solid var(--divider);}
.vas .tbl thead th.right,.vas .tbl tbody td.right{text-align:right;}
.vas .tbl tbody td{padding:16px 24px;border-bottom:1px solid var(--divider);font-size:14px;color:var(--ink);}
.vas .tbl tbody tr:last-child td{border-bottom:none;}
.vas .tbl tbody tr:hover{background:var(--green-50);}
.vas .tbl .desc{color:var(--ink-light);font-size:13px;}
.vas .status{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;padding:6px 12px;border-radius:var(--r-pill);}
.vas .status .d{width:7px;height:7px;border-radius:50%;}
.vas .status.paid{background:var(--green-100);color:var(--green);} .vas .status.paid .d{background:var(--green);}
.vas .status.open{background:var(--gold-light);color:var(--gold-600);} .vas .status.open .d{background:var(--gold-600);}

.vas .foot-note{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-top:4px;padding:20px 24px;border:1px dashed var(--divider);border-radius:var(--r-lg);background:rgba(255,255,255,0.5);}
.vas .foot-note .t{font-size:14px;color:var(--ink-light);}
.vas .foot-note .t b{color:var(--green-700);}
.vas .link-muted{font-size:13.5px;font-weight:600;color:var(--muted);text-decoration:underline;text-underline-offset:3px;cursor:pointer;}
.vas .link-muted:hover{color:var(--error);}

@media (max-width:1080px){
  .vas .hero-grid{grid-template-columns:1fr;gap:24px;}
  .vas .cols{grid-template-columns:1fr;}
}
@media (max-width:720px){
  .vas .hero-r{grid-template-columns:1fr 1fr;}
  .vas .plan{grid-template-columns:auto 1fr;}
  .vas .plan .pr{grid-column:2;text-align:left;margin-top:6px;}
}
`;
