import { describe, expect, it } from 'vitest';
import { parseLoginInput } from '../lib/loginLink';

const LINK =
  'https://abc.supabase.co/auth/v1/verify?token=281495d4280688e9576dc09d9aaeaa45b883bb0db1bb5dd06cd47e83&type=magiclink&redirect_to=https://staff-hub-rho.vercel.app';

describe('ログインの貼り付け', () => {
  it('メールのリンクから合言葉を取り出す', () => {
    expect(parseLoginInput(LINK)).toEqual({ tokenHash: '281495d4280688e9576dc09d9aaeaa45b883bb0db1bb5dd06cd47e83', type: 'magiclink' });
  });
  it('前後に空白や改行があっても読める', () => {
    expect(parseLoginInput(`  ${LINK}\n`)).toMatchObject({ type: 'magiclink' });
  });
  it('メールの HTML のまま（&amp;）でも読める', () => {
    expect(parseLoginInput(LINK.replace(/&/g, '&amp;'))).toMatchObject({ tokenHash: expect.stringMatching(/^2814/) });
  });
  it('メールアプリに包まれたリンク（google.com/url?q=…）でも読める', () => {
    const wrapped = `https://www.google.com/url?q=${encodeURIComponent(LINK)}&sa=D`;
    expect(parseLoginInput(wrapped)).toMatchObject({ tokenHash: expect.stringMatching(/^2814/), type: 'magiclink' });
  });
  it('6桁の数字はそのまま数字として扱う', () => {
    expect(parseLoginInput('123 456')).toEqual({ code: '123456' });
    expect(parseLoginInput('12345678')).toEqual({ code: '12345678' });
  });
  it('関係ない文字は読まない', () => {
    expect(parseLoginInput('https://example.com/')).toBeNull();
    expect(parseLoginInput('12345')).toBeNull();
  });
});
