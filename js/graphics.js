// 表示倍率は CSS ピクセル基準。DPR 1 の PC も高画質では縮小描画で輪郭を滑らかにする。
export function graphics(settings, mobile, dpr = window.devicePixelRatio || 1) {
  const lite = !!settings.lite;
  const q = lite ? 0 : [0,1,2,3].includes(settings.quality) ? settings.quality : 1;
  const ratio = lite ? 0.75 : mobile
    ? Math.min(dpr, [1,1.5,2.15,2.85][q])
    : Math.max([0.9,1,1.35,1.8][q], Math.min(dpr, [1,1.5,2,2.5][q]));
  const ultra = q === 3 && !mobile;
  return {
    q, lite, mobile, pixelRatio: ratio,
    minRatio: lite ? 0.6 : (mobile ? [0.75,1,1.35,1.75] : [0.8,0.95,1,1.25])[q],
    maxPixels: lite ? 950000 : (mobile ? [1.05,1.4,2.15,3.05] : [2.1,3.7,5.8,8.2944])[q]*1e6,
    shadow: lite ? 0 : (mobile ? [0,1024,1536,2048] : [0,1536,2048,4096])[q],
    extent: [0,54,74,90][q], grass: lite ? 0 : (mobile ? [18,30,40,48] : [20,36,54,64])[q],
    terrTex: lite ? 0 : ultra ? 1024 : q === 0 ? 256 : 512,
    folTex: lite || !q ? 256 : ultra ? 1024 : 512,
    aniso: ultra ? 8 : mobile && q < 2 ? 2 : 4,
    post: q >= 2 && (!mobile || q === 3), ultra, aa: !lite, refr: q >= 1,
  };
}
