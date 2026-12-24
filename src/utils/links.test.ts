// Links externos: Google Maps pelo endereço e WhatsApp pelo telefone. Na tela
// do atendimento, tocar no local abre o mapa e no telefone abre o WhatsApp.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { linkMaps, linkWhatsApp } from './links';

describe('links', () => {
  it('Maps: busca pelo nome e endereço da clínica', () => {
    expect(linkMaps('Espaço Bella Estética', 'Rua das Flores, 100 - São Paulo - SP')).toBe(
      'https://www.google.com/maps/search/?api=1&query=Espa%C3%A7o%20Bella%20Est%C3%A9tica%2C%20Rua%20das%20Flores%2C%20100%20-%20S%C3%A3o%20Paulo%20-%20SP',
    );
    expect(linkMaps(null, 'Rua A, 1')).toBe('https://www.google.com/maps/search/?api=1&query=Rua%20A%2C%201');
    expect(linkMaps('Clínica', null)).toBeNull();
  });

  it('WhatsApp: só os números, com 55 quando é número brasileiro', () => {
    expect(linkWhatsApp('(11) 98888-7777')).toBe('https://wa.me/5511988887777');
    expect(linkWhatsApp('+55 11 98888-7777')).toBe('https://wa.me/5511988887777');
    expect(linkWhatsApp('')).toBeNull();
    expect(linkWhatsApp(null)).toBeNull();
  });
});

describe('tela do atendimento', () => {
  const tela = readFileSync(path.resolve(__dirname, '../pages/usuario/agenda/DetalhesAgendamentoPage.tsx'), 'utf-8');

  it('o local abre o Maps e o telefone abre o WhatsApp', () => {
    expect(tela).toMatch(/icone=\{<Localizacao \/>\}[\s\S]{0,400}href=\{linkMaps\(/);
    expect(tela).toMatch(/icone=\{<Telefone \/>\}[\s\S]{0,400}href=\{linkWhatsApp\(/);
  });

  it('o link abre fora do app, com segurança', () => {
    expect(tela).toMatch(/target="_blank"/);
    expect(tela).toMatch(/rel="noopener noreferrer"/);
  });
});
