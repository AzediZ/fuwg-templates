/* FUWG Templates: unit pictograms for the division designer.
 * Original drawings in the spirit of the in-game division designer icons
 * (a soldier for infantry, a truck for motorised, a tank for armour, and so on).
 * Every picture is drawn on a 40 x 26 grid and coloured with currentColor. */
(function () {
  'use strict';

  const f = (d) => `<path class="f" d="${d}"/>`;
  const k = (d) => `<path class="k" d="${d}"/>`;
  const s = (d, w = 1.6) => `<path class="s" stroke-width="${w}" d="${d}"/>`;
  const ks = (d, w = 1) => `<path class="ks" stroke-width="${w}" d="${d}"/>`;
  const dot = (x, y, r, cls = 'f') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}"/>`;
  const ring = (x, y, r, w = 1.6) => `<circle class="s" stroke-width="${w}" cx="${x}" cy="${y}" r="${r}"/>`;
  const rect = (x, y, w, h, rx = 0, cls = 'f') => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
  const place = (svg, tx, ty, sc = 1) => `<g transform="translate(${tx} ${ty}) scale(${sc})">${svg}</g>`;
  const dim = (svg, o = 0.5) => `<g opacity="${o}">${svg}</g>`;
  // Shrink a picture so it sits on the ground line (y 24) between x0 and x0 + 40*sc.
  const fit = (svg, x0, sc) => place(svg, x0, 24 - 24 * sc, sc);

  // ---------------------------------------------------------------- people and animals
  function soldier(x, o = {}) {
    const head = o.cap
      ? f(`M${x - 2.7} 4.6Q${x} 1 ${x + 2.7} 4.6L${x + 4.3} 5.3H${x - 2.7}Z`)
      : f(`M${x - 3.4} 5.3Q${x} -0.6 ${x + 3.4} 5.3Z`);
    return dot(x, 5.6, 2.5) + head
      + f(`M${x - 2.7} 8.5H${x + 2.7}L${x + 2.1} 16.2H${x - 2.1}Z`)
      + s(`M${x - 1.1} 15.6L${x - 2.8} 23.7M${x + 1.1} 15.6L${x + 3} 23.7`, 2.3)
      + s(`M${x - 4.2} 18.4L${x + 5.8} 2.2`, 1.3)
      + s(`M${x + 2.3} 9.3L${x + 3.8} 12.9L${x + 0.6} 13.9`, 1.8);
  }
  const squad = (o) => dim(soldier(26, o), 0.55) + soldier(15, o);

  const horse = () =>
    f('M9.5 11.5Q10 9.6 13 9.6H24.5L29.5 4.6Q31 2.8 33 3.6L36.6 7.4Q37.2 8.6 36 9L32.6 8.2L29.6 12Q29.4 15.6 28.6 16.6L29.6 23.8H28L26.4 17.4H25.4L26 23.8H24.4L23.2 17.6H15.2L14.4 23.8H12.8L12.4 17.6H11.8L11 23.8H9.4L9.8 16.6Q8.8 15 9.5 11.5Z')
    + s('M9.8 11.8Q6.4 13 6.2 19.4', 1.6);
  const camel = () =>
    f('M9.5 13Q10 11.6 12.5 11Q15 5.6 19 5.8Q23 6 24.5 11H27.4Q29 8 30 4.2Q30.6 2.4 32.6 2.8L35.6 4Q36.2 5 35 5.4H33Q32 9.8 30 13.6Q29.6 16 28.6 16.8L29.4 23.8H27.8L26.6 17.6L25.8 23.8H24.2V17.6H15L14.4 23.8H12.8L12.6 17.6L11.6 23.8H10L10.4 16.6Q9 15.6 9.5 13Z')
    + s('M9.8 13.4Q7 14.6 7 19', 1.4);
  const rider = (x, y) => dot(x, y, 1.9) + f(`M${x - 1.7} ${y + 2.2}H${x + 1.7}L${x + 2.5} ${y + 7.6}H${x - 2.5}Z`) + s(`M${x} ${y + 7.4}L${x + 1.8} ${y + 12}`, 1.6);
  const cavalry = () => horse() + rider(20, 1.6);
  const camelry = () => camel() + rider(19, -0.4);

  const bicycle = () =>
    ring(10, 19.5, 4.3, 1.4) + ring(29, 19.5, 4.3, 1.4)
    + s('M10 19.5L16 12.2H26L29 19.5M16 12.2L19.6 19.5L26 12.2M14.6 10.6H18M26 12.2L25.2 9.6H28.2', 1.4)
    + dot(20.2, 3.4, 2.2) + f('M17.6 2.8Q20.2 -0.6 22.8 2.8Z')
    + s('M19.8 5.6L17.2 11', 2.6) + s('M19.4 7.2L25.6 9.8', 1.6) + s('M17.2 11L21.8 14.6L19.6 19.4', 1.8);

  const parachute = () =>
    f('M2 9.4Q10 -3.6 18 9.4Q16 7.8 14 9.4Q12 7.8 10 9.4Q8 7.8 6 9.4Q4 7.8 2 9.4Z')
    + s('M2.4 9.4L10 18M10 9.4V18M17.6 9.4L10 18', 0.8);
  const mountains = () => dim(f('M0.5 24L9 10.5L13.5 16L20 6L31 24Z'), 0.4);
  const waves = (y = 23.4) => s(`M1 ${y}q2.4-2.4 4.8 0t4.8 0t4.8 0t4.8 0t4.8 0t4.8 0t4.8 0t4.8 0`, 1.5);

  // ---------------------------------------------------------------- vehicles
  const truck = () =>
    f('M3 8.6Q3 6 5.6 6H24V18.4H3Z') + ks('M9 6.6V17.8M15 6.6V17.8M20.6 6.6V17.8', 0.8)
    + f('M25 9.6H31.4L36 14.4V18.4H25Z') + k('M26.8 11.1H30.8L33.6 14.4H26.8Z')
    + rect(2.5, 18, 34.5, 2.4)
    + dot(9, 21.2, 3) + dot(30, 21.2, 3) + dot(9, 21.2, 1.1, 'k') + dot(30, 21.2, 1.1, 'k');
  const bus = () =>
    f('M2.5 7.5Q2.5 5.5 4.5 5.5H33Q36.5 5.5 37.4 9.5L38 18.6H2.5Z')
    + k('M5 8H10V12.6H5ZM12 8H17V12.6H12ZM19 8H24V12.6H19ZM26 8H31V12.6H26ZM33 8H35.4L36 12.6H33Z')
    + dot(10, 20.8, 3) + dot(30, 20.8, 3) + dot(10, 20.8, 1.1, 'k') + dot(30, 20.8, 1.1, 'k');
  const halftrack = () =>
    f('M3 17L6.5 10.4H25L28.4 12.4H34L37.6 17Z') + k('M28.6 13.4H33.2L34.6 15.6H28.6Z')
    + rect(2.5, 17.2, 24, 6.6, 3.3)
    + [6.5, 11.5, 16.5, 21.5].map((x) => dot(x, 20.5, 1.5, 'k')).join('')
    + dot(32.4, 21, 3) + dot(32.4, 21, 1.1, 'k');
  const armoredCar = () =>
    f('M4 17.4L6.2 11.2H31L35 14L36 17.4Z')
    + f('M14 11.4L15.6 7H22.4L24 11.4Z') + rect(22, 8.1, 9.5, 1.5)
    + rect(3.6, 17, 33, 1.8)
    + [9.5, 18, 29.5].map((x) => dot(x, 20.6, 3.1) + dot(x, 20.6, 1.1, 'k')).join('');

  // Tracked chassis shared by tanks, SPGs, tank destroyers and SP anti-air.
  const tracks = () => rect(3, 16.4, 33, 7.2, 3.6) + [7, 12, 17, 22, 27, 32].map((x) => dot(x, 20, 1.7, 'k')).join('');
  const hull = () => f('M5 16.6L7.5 12.4H32L35.5 16.6Z');
  const TANK = {
    light: { sc: 0.8, x: 4, turret: 'M13 12.6L14.8 8.2H24L25.8 12.6Z', gun: [24, 9.6, 9, 1.6] },
    medium: { sc: 0.9, x: 2, turret: 'M12.5 12.6L14.5 7.6H24.5L26.5 12.6Z', gun: [24, 9.2, 12.5, 1.8] },
    heavy: { sc: 1, x: 0, turret: 'M11 12.6L13 6.4H25.6L27.6 12.6Z', gun: [25, 8.6, 13.6, 2.2] },
    modern: { sc: 1, x: 0, turret: 'M11.5 12.6L14.4 8.6H25.6L29 12.6Z', gun: [27, 9.8, 12.8, 1.6] },
  };
  function tankBody(size, top) {
    const t = TANK[size] || TANK.medium;
    return fit(tracks() + hull() + top(t), t.x, t.sc);
  }
  const tank = (size) => tankBody(size, (t) => f(t.turret) + rect(...t.gun));
  const flameTank = (size) => tankBody(size, (t) => f(t.turret) + rect(t.gun[0], t.gun[1], 5, t.gun[3])
    + f(`M${t.gun[0] + 4.6} ${t.gun[1] + 0.8}Q${t.gun[0] + 8.6} ${t.gun[1] - 3.4} ${t.gun[0] + 12.6} ${t.gun[1] - 2.2}Q${t.gun[0] + 10.4} ${t.gun[1] - 0.6} ${t.gun[0] + 14.4} ${t.gun[1] + 0.8}Q${t.gun[0] + 10.4} ${t.gun[1] + 2.4} ${t.gun[0] + 12.6} ${t.gun[1] + 4}Q${t.gun[0] + 8.6} ${t.gun[1] + 5} ${t.gun[0] + 4.6} ${t.gun[1] + 0.8}Z`));
  const spg = (size) => tankBody(size, () => f('M8.6 12.6L10 7.4H22.6L24.6 12.6Z') + s('M20.4 9.6L35.4 3.2', 2.3));
  const tankDestroyer = (size) => tankBody(size, () => f('M11 12.6L15 7.8H27L30.4 12.6Z') + rect(27, 9.3, 12, 1.8) + rect(37.4, 8.5, 2.2, 3.4));
  const spaa = (size) => tankBody(size, () => f('M13 12.6L14 9.6H26L27 12.6Z') + s('M18.4 10.2L25.6 2.4M21.6 10.8L28.8 3', 1.5));
  const superTank = () => tracks().replace(/x="3"/, 'x="1"').replace(/width="33"/, 'width="37.5"')
    + f('M3 16.6L5.6 12.4H34L37.8 16.6Z') + f('M15 12.6L17 6.4H29L31 12.6Z') + rect(28.6, 8.4, 11, 2.3)
    + f('M5.4 12.6L6.6 9.6H12.4L13.4 12.6Z') + rect(12, 10.4, 5.6, 1.2);

  // ---------------------------------------------------------------- guns
  const fieldGun = () =>
    s('M16 19.6L3 23.6', 2.4) + s('M13.4 17L34.6 6.2', 2.6) + rect(11.4, 15, 5, 4, 0.6)
    + ring(17.4, 19.2, 4.4, 1.9) + s('M17.4 14.8V23.6M13 19.2H21.8', 0.9) + dot(17.4, 19.2, 1.3);
  const bigGun = () =>
    s('M14 20L2 23.6', 2.8) + s('M10.6 17.4L37 4', 3.6) + rect(8, 13.6, 9, 6, 1)
    + ring(14, 19.4, 4.4, 2.2) + ring(24, 19.4, 4.4, 2.2) + dot(14, 19.4, 1.3) + dot(24, 19.4, 1.3);
  const atGun = () =>
    s('M15 19.8L2.6 23.6', 2.2) + f('M10 8.4L19.6 9.8V18.6L10 17.2Z')
    + rect(19, 12.3, 16, 2) + rect(34.4, 11.4, 3.2, 3.8, 0.4)
    + ring(16, 19.6, 3.8, 1.8) + dot(16, 19.6, 1.2);
  const aaGun = () =>
    s('M4 23H36', 2.4) + s('M9 23L13 19.4M31 23L27 19.4', 1.8)
    + f('M14 19.8H26L24.4 15H15.6Z') + f('M16.4 15.4L18 11.6H23.4L24.8 15.4Z')
    + s('M19.6 12.6L28.8 1.8M22.4 13.8L31.6 3', 1.7);
  const rocketRack = () => `<g transform="rotate(-20 20 13)">${rect(6, 9.4, 27, 7.6, 1)}${ks('M6.6 11.9H32.4M6.6 14.4H32.4', 0.9)}</g>`;
  const rockets = () => rocketRack() + s('M8 20.4H31', 2) + s('M13 16L10.6 20.4M25 12L27.4 20.4', 1.7)
    + dot(12, 21.4, 2.6) + dot(27, 21.4, 2.6) + dot(12, 21.4, 0.9, 'k') + dot(27, 21.4, 0.9, 'k');
  const rocketTruck = () =>
    place(rocketRack(), 0, -2.6) + f('M27 9.6H32.4L36.4 14.4V18.4H27Z') + k('M28.6 11.1H32L34.4 14.4H28.6Z')
    + rect(2.5, 18, 34.5, 2.4) + s('M8 18V14.6M20 18V12', 1.6)
    + dot(9, 21.2, 3) + dot(30, 21.2, 3) + dot(9, 21.2, 1.1, 'k') + dot(30, 21.2, 1.1, 'k');
  const mortar = () => f('M7 22.4H20V24H7Z') + s('M13.6 22.4L26.6 4.4', 3) + s('M22.2 11L18.6 23.6M22.2 11L27.6 23.6', 1.4);
  const machineGun = () =>
    s('M17 14L10 23.6M17 14L22.6 23.6M17 14L15.4 23.6', 1.5)
    + rect(8, 10.4, 16, 3.8, 0.8) + rect(24, 11, 12.6, 2.6) + ks('M26.4 12.3H34.4', 1.2)
    + rect(5.6, 11, 2.8, 5.2, 0.8) + rect(12.6, 14.2, 5.4, 3.8, 0.6);
  const missile = () => f('M18 3.6Q20 -0.6 22 3.6V18H18Z') + f('M18 13L15 18.4H18ZM22 13L25 18.4H22Z')
    + s('M9 23.4H31', 2.4) + s('M13.6 23.4L18 18.4M26.4 23.4L22 18.4', 1.4);

  // ---------------------------------------------------------------- support company pictures
  const engineer = () =>
    s('M10 6.2L33.6 24', 2) + s('M16 0.8Q7.4 3.4 5 12.6', 2.6)
    + s('M31.4 2.8L15.6 17.6', 2) + s('M29.4 0.8L33.4 4.8', 1.8)
    + f('M17.6 16.4L10.4 23.4Q7.6 25.8 5.4 23.6Q3.2 21.4 5.6 18.6L12.6 11.6Z');
  const binoculars = () =>
    rect(6, 7.4, 11.2, 14.6, 3.4) + rect(22.8, 7.4, 11.2, 14.6, 3.4) + rect(16, 9.6, 8, 5)
    + rect(8, 3.6, 7.2, 4.6, 1) + rect(24.8, 3.6, 7.2, 4.6, 1)
    + dot(11.6, 17.6, 3, 'k') + dot(28.4, 17.6, 3, 'k');
  const radio = () =>
    rect(6, 10.6, 17, 12.4, 1.6) + dot(10.6, 15.4, 2, 'k') + dot(17.6, 15.4, 2, 'k') + k('M9 19.4H20.6V20.8H9Z')
    + s('M20 10.6L26.6 2', 1.5) + s('M28.4 7.8Q31 10.4 28.4 13M31.4 5.4Q35.6 10.4 31.4 15.4', 1.5);
  const cross = () => f('M16.6 2.6H23.4V9.6H30.4V16.4H23.4V23.4H16.6V16.4H9.6V9.6H16.6Z');
  const crates = () =>
    rect(4.6, 13.6, 12.6, 10.2, 0.6) + rect(18.2, 13.6, 12.6, 10.2, 0.6) + rect(11.4, 2.6, 12.6, 10.2, 0.6)
    + ks('M5.2 18.7H16.6M18.8 18.7H30.2M12 7.7H23.4', 1) + rect(31.8, 17.4, 4.6, 6.4, 0.6);
  const wrench = () =>
    s('M9.4 22.6L24.6 8.8', 3.4)
    + f('M22.2 11.4Q20.4 6.4 23.6 3.2Q26.6 0.4 30.6 1.4L26.8 5.2L28 9L31.8 10.2L35.6 6.4Q36.6 10.4 33.8 13.4Q30.6 16.6 25.6 14.8Z')
    + ring(8.6, 23.4, 2, 1.4);
  const police = () => f('M20 1.6L32.6 5.6V12.6Q32.6 20.6 20 25Q7.4 20.6 7.4 12.6V5.6Z')
    + '<text class="kt" x="20" y="16.6" text-anchor="middle">MP</text>';
  const flag = () => s('M11 2.4V24', 1.8) + f('M11.6 2.6H31L27 7.8L31 13H11.6Z') + s('M7 24H15', 2);
  const helicopter = () =>
    `<ellipse class="f" cx="15.6" cy="15" rx="8.6" ry="5.2"/>` + k('M8.4 13.6Q9.4 10.6 13 10.4V14.4H8.4Z')
    + s('M23 14H36.4', 2.2) + s('M36 10.4V17.6', 1.4) + s('M2 7H33', 1.4) + s('M16.4 7V10.2', 1.8)
    + s('M9.6 22.6H23.4M12 20.2V22.6M21 20.2V22.6', 1.2);
  const crosshair = () => ring(20, 13, 8.4, 1.6) + s('M20 1.6V8.8M20 17.2V24.4M8.4 13H15.6M24.4 13H31.6', 1.4) + dot(20, 13, 1.3);
  const grenade = () => s('M8 23.4L20.6 10.8', 2.8)
    + `<rect class="f" x="18.6" y="2.6" width="10" height="13" rx="2.2" transform="rotate(45 23.6 9.1)"/>`
    + ks('M20.6 6.4L26.8 12.6', 0.9);
  const snowflake = () => s('M20 2V24M10.5 7.5L29.5 18.5M10.5 18.5L29.5 7.5', 1.8)
    + s('M17 3.6L20 6.4L23 3.6M17 22.4L20 19.6L23 22.4M9.6 11.4L13.4 10.4L12.4 6.6M30.4 14.6L26.6 15.6L27.6 19.4M12.4 19.4L13.4 15.6L9.6 14.6M27.6 6.6L26.6 10.4L30.4 11.4', 1.2);
  const anchor = () => ring(20, 4.6, 2.4, 1.6) + s('M20 7V23.4M14.6 10.2H25.4', 1.8) + s('M10 15.6Q11 23.6 20 23.6Q29 23.6 30 15.6', 1.8)
    + f('M8 17.6L10 13.6L12.4 17.2ZM32 17.6L30 13.6L27.6 17.2Z');
  const plane = () => f('M20 2Q21.6 2 21.6 5.6V10.6L35 15.6V18L21.6 15.6V20.6L25 22.8V24.4L20 23.2L15 24.4V22.8L18.4 20.6V15.6L5 18V15.6L18.4 10.6V5.6Q18.4 2 20 2Z');
  const text = (t) => `<text class="ft" x="20" y="17" text-anchor="middle">${String(t).replace(/[&<>"']/g, '')}</text>`;

  // A vehicle pulling a gun: the mover on the left, the gun on the right.
  const towed = (mover, gun) => fit(mover, -0.6, 0.6) + fit(gun, 14.6, 0.64);

  const sizeOf = (id) => (/super_heavy/.test(id) ? 'super' : /modern/.test(id) ? 'modern' : /heavy/.test(id) ? 'heavy' : /light/.test(id) ? 'light' : 'medium');

  function gunFor(id, t) {
    if (t.has('anti_air') || /anti_air/.test(id)) return aaGun;
    if (t.has('anti_tank') || /anti_tank/.test(id)) return atGun;
    if (/rocket/.test(id)) return rockets;
    return fieldGun;
  }

  function armour(id, t) {
    const size = sizeOf(id);
    if (/land_cruiser/.test(id) || size === 'super' && !t.has('artillery') && !t.has('anti_tank') && !t.has('anti_air')) return superTank();
    const sz = size === 'super' ? 'heavy' : size;
    if (t.has('flame') || /flame/.test(id)) return flameTank(sz);
    if (t.has('anti_air')) return spaa(sz);
    if (t.has('anti_tank')) return tankDestroyer(sz);
    if (t.has('artillery') || /SPG|sp_artillery/.test(id)) return spg(sz);
    return tank(sz);
  }

  function supportPicture(id, u, t) {
    const hq = {
      hq_support_company: flag, local_hq: flag, hq_engineer: engineer, hq_recon: binoculars, hq_military_police: police,
      hq_maintenance: wrench, hq_field_hospital: cross, hq_logistics: crates, hq_signal: radio,
      hq_naval_liaison: anchor, hq_air_liaison: plane, hq_specops: grenade,
    };
    if (hq[id]) return hq[id]();
    if (/hospital/.test(id)) return cross();
    if (/helicopter/.test(id)) return helicopter();
    if (/flame/.test(id)) return flameTank(sizeOf(id));
    if (/engineer|pioneer/.test(id)) return engineer();
    if (/armored_signal_recon/.test(id)) return tank('light');
    if (/signal/.test(id)) return radio();
    if (/maintenance/.test(id)) return wrench();
    if (/winter/.test(id)) return snowflake();
    if (/logistics/.test(id)) return crates();
    if (/police/.test(id)) return police();
    if (/sniper/.test(id)) return crosshair();
    if (/sturmtruppe|blackshirt/.test(id)) return grenade();
    if (/rearguard/.test(id)) return soldier(20);
    if (/heavy_mg/.test(id)) return machineGun();
    if (/mortar|fire_support/.test(id)) return mortar();
    if (/ballistic/.test(id)) return missile();
    if (/elephant/.test(id)) return text('ELE');
    if (/armored_car/.test(id)) return armoredCar();
    if (/light_tank_recon|airborne_light_armor/.test(id)) return tank('light');
    if (/recon|ranger|patrol|northern/.test(id)) return binoculars();
    if (t.has('armor') || /super_heavy_armor|land_cruiser/.test(id)) return armour(id, t);
    if (/super_heavy_artillery/.test(id)) return bigGun();
    if (/mountain_artillery/.test(id)) return mountains() + fieldGun();
    if (t.has('anti_air') || /anti_air/.test(id)) return aaGun();
    if (t.has('anti_tank') || /anti_tank/.test(id)) return atGun();
    if (/rocket/.test(id)) return rockets();
    if (t.has('artillery') || /artillery|guns/.test(id)) return fieldGun();
    return text(String(u.abbr || '').slice(0, 4));
  }

  function battalionPicture(rawId, u, t) {
    const id = rawId.replace(/^hq_/, '');
    if (/amphibious_mechanized/.test(id)) return fit(halftrack(), 2, 0.9) + waves(24.4);
    if (t.has('armor')) {
      const pic = armour(id, t);
      return t.has('amphibious') || /amphibious/.test(id) ? fit(pic, 2, 0.9) + waves(24.4) : pic;
    }
    if (/armored_car/.test(id)) return armoredCar();
    if (/motorized_rocket/.test(id)) return rocketTruck();
    const support = t.has('artillery') || t.has('anti_tank') || t.has('anti_air');
    if (support) {
      const gun = gunFor(id, t);
      if (/^mot_/.test(id) || t.has('motorized')) return towed(truck(), gun());
      if (/^mech_/.test(id) || t.has('mechanized')) return towed(halftrack(), gun());
      if (/^horse_/.test(id)) return towed(horse(), gun());
      if (/^camel_/.test(id)) return towed(camel(), gun());
      return gun();
    }
    if (/^bus$/.test(id)) return bus();
    if (t.has('mechanized')) return halftrack();
    if (t.has('motorized')) return truck();
    if (/camel/.test(id)) return camelry();
    if (/cavalry/.test(id)) return cavalry();
    if (/bicycle/.test(id)) return bicycle();
    if (/paratrooper/.test(id)) return parachute() + soldier(27);
    if (/mountain/.test(id)) return mountains() + soldier(24);
    if (/marine/.test(id)) return dim(soldier(26), 0.55) + soldier(15) + waves(24.6);
    if (/militia|irregular|penal/.test(id)) return squad({ cap: true });
    return squad();
  }

  window.FUWGIcons = {
    /** Inner SVG markup (40 x 26 grid) for a land unit. */
    unit(id, u) {
      const t = new Set(u.types || []);
      return u.support ? supportPicture(id, u, t) : battalionPicture(id, u, t);
    },
  };
})();
