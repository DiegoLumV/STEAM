// b3/controls.mjs — control de camara orbital (rotar / acercar / desplazar) con mouse, rueda y tactil, con inercia.
import { Vector2, Vector3, Quaternion } from './math.mjs';
const EPS = 0.000001, TWO_PI = Math.PI * 2;
class Spherical { constructor(r = 1, p = 0, t = 0) { this.radius = r; this.phi = p; this.theta = t; } setFromVector3(v) { this.radius = v.length(); if (this.radius === 0) { this.theta = 0; this.phi = 0; } else { this.theta = Math.atan2(v.x, v.z); this.phi = Math.acos(Math.min(1, Math.max(-1, v.y / this.radius))); } return this; } makeSafe() { this.phi = Math.max(EPS, Math.min(Math.PI - EPS, this.phi)); return this; } }
export class OrbitControls {
  constructor(object, domElement) {
    this.object = object; this.domElement = domElement; this.enabled = true; this.target = new Vector3();
    this.minDistance = 0; this.maxDistance = Infinity; this.minPolarAngle = 0; this.maxPolarAngle = Math.PI; this.minAzimuthAngle = -Infinity; this.maxAzimuthAngle = Infinity;
    this.enableDamping = false; this.dampingFactor = 0.05; this.enableZoom = true; this.zoomSpeed = 1; this.enableRotate = true; this.rotateSpeed = 1; this.enablePan = true; this.panSpeed = 1; this.screenSpacePanning = true;
    this.autoRotate = false; this.autoRotateSpeed = 2; this._l = {};
    const scope = this, sph = new Spherical(), sphD = new Spherical(), pan = new Vector3(), off = new Vector3(), q = new Quaternion(), qi = new Quaternion().copy(new Quaternion().setFromUnitVectors(object.up, new Vector3(0, 1, 0))).invert();
    let scale = 1, zoomChanged = false; const rs = new Vector2(), re = new Vector2(), rd = new Vector2(), ps = new Vector2(), pe = new Vector2(), pd = new Vector2(), ds = new Vector2(), de = new Vector2(), dd = new Vector2();
    let state = 'none'; const ptrs = new Map(); const last = { p: new Vector3(), q: new Quaternion(), z: 0 };
    const rotL = (a) => { sphD.theta -= a; }, rotU = (a) => { sphD.phi -= a; };
    const panL = (d, m) => { const v = new Vector3(); v.setFromMatrixColumn(m, 0); v.multiplyScalar(-d); pan.add(v); };
    const panU = (d, m) => { const v = new Vector3(); if (scope.screenSpacePanning) v.setFromMatrixColumn(m, 1); else { v.setFromMatrixColumn(m, 0); v.crossVectors(scope.object.up, v); } v.multiplyScalar(d); pan.add(v); };
    const panBy = (dx, dy) => {
      const el = scope.domElement, p = scope.object.position; off.copy(p).sub(scope.target); let dist = off.length(); dist *= Math.tan((scope.object.fov / 2) * Math.PI / 180);
      panL(2 * dx * dist / el.clientHeight, scope.object.matrix); panU(2 * dy * dist / el.clientHeight, scope.object.matrix);
    };
    const dollyIn = (s) => { scale /= s; }, dollyOut = (s) => { scale *= s; }, zoomScale = () => Math.pow(0.95, scope.zoomSpeed);
    this.update = function () {
      const p = scope.object.position; off.copy(p).sub(scope.target); off.applyQuaternion(q.setFromUnitVectors(scope.object.up, new Vector3(0, 1, 0))); sph.setFromVector3(off);
      if (scope.autoRotate && state === 'none') rotL(TWO_PI / 60 / 60 * scope.autoRotateSpeed);
      if (scope.enableDamping) { sph.theta += sphD.theta * scope.dampingFactor; sph.phi += sphD.phi * scope.dampingFactor; } else { sph.theta += sphD.theta; sph.phi += sphD.phi; }
      let mn = scope.minAzimuthAngle, mx = scope.maxAzimuthAngle; if (isFinite(mn) && isFinite(mx)) { if (mn < -Math.PI) mn += TWO_PI; else if (mn > Math.PI) mn -= TWO_PI; if (mx < -Math.PI) mx += TWO_PI; else if (mx > Math.PI) mx -= TWO_PI; sph.theta = mn <= mx ? Math.max(mn, Math.min(mx, sph.theta)) : (sph.theta > (mn + mx) / 2 ? Math.max(mn, sph.theta) : Math.min(mx, sph.theta)); }
      sph.phi = Math.max(scope.minPolarAngle, Math.min(scope.maxPolarAngle, sph.phi)); sph.makeSafe(); sph.radius *= scale; sph.radius = Math.max(scope.minDistance, Math.min(scope.maxDistance, sph.radius));
      if (scope.enableDamping) scope.target.addScaledVector(pan, scope.dampingFactor); else scope.target.add(pan);
      const sinPR = Math.sin(sph.phi) * sph.radius; off.set(sinPR * Math.sin(sph.theta), Math.cos(sph.phi) * sph.radius, sinPR * Math.cos(sph.theta)); off.applyQuaternion(q.invert());
      p.copy(scope.target).add(off); scope.object.lookAt(scope.target);
      if (scope.enableDamping) { sphD.theta *= 1 - scope.dampingFactor; sphD.phi *= 1 - scope.dampingFactor; pan.multiplyScalar(1 - scope.dampingFactor); } else { sphD.set ? 0 : 0; sphD.theta = 0; sphD.phi = 0; pan.set(0, 0, 0); }
      scale = 1;
      if (zoomChanged || last.p.distanceToSquared(scope.object.position) > EPS || 8 * (1 - last.q.dot(scope.object.quaternion)) > EPS) { last.p.copy(scope.object.position); last.q.copy(scope.object.quaternion); zoomChanged = false; scope.dispatchEvent({ type: 'change' }); return true; }
      return false;
    };
    // ---- eventos
    const el = domElement; el.style.touchAction = 'none';
    const onDown = (e) => {
      if (!scope.enabled) return; ptrs.set(e.pointerId, e); try { el.setPointerCapture(e.pointerId); } catch (x) { /* */ }
      if (e.pointerType === 'touch') { if (ptrs.size === 1) { state = 'rotate'; rs.set(e.clientX, e.clientY); } else { state = 'dollypan'; const [a, b] = [...ptrs.values()]; const x = 0.5 * (a.clientX + b.clientX), y = 0.5 * (a.clientY + b.clientY); ps.set(x, y); ds.set(0, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)); } }
      else { const b = e.button; if (b === 0) { if (e.ctrlKey || e.metaKey || e.shiftKey) { if (!scope.enablePan) return; state = 'pan'; ps.set(e.clientX, e.clientY); } else { if (!scope.enableRotate) return; state = 'rotate'; rs.set(e.clientX, e.clientY); } } else if (b === 1) { if (!scope.enableZoom) return; state = 'dolly'; ds.set(e.clientX, e.clientY); } else if (b === 2) { if (!scope.enablePan) return; state = 'pan'; ps.set(e.clientX, e.clientY); } }
      scope.dispatchEvent({ type: 'start' });
    };
    const onMove = (e) => {
      if (!scope.enabled || state === 'none') return; if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, e);
      if (state === 'rotate') { re.set(e.clientX, e.clientY); rd.subVectors(re, rs).multiplyScalar(scope.rotateSpeed); rotL(TWO_PI * rd.x / el.clientHeight); rotU(TWO_PI * rd.y / el.clientHeight); rs.copy(re); }
      else if (state === 'pan') { pe.set(e.clientX, e.clientY); pd.subVectors(pe, ps).multiplyScalar(scope.panSpeed); panBy(pd.x, pd.y); ps.copy(pe); }
      else if (state === 'dolly') { de.set(e.clientX, e.clientY); dd.subVectors(de, ds); if (dd.y > 0) dollyOut(zoomScale()); else if (dd.y < 0) dollyIn(zoomScale()); ds.copy(de); }
      else if (state === 'dollypan' && ptrs.size >= 2) { const [a, b] = [...ptrs.values()]; const x = 0.5 * (a.clientX + b.clientX), y = 0.5 * (a.clientY + b.clientY); pe.set(x, y); pd.subVectors(pe, ps).multiplyScalar(scope.panSpeed); panBy(pd.x, pd.y); ps.copy(pe); const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); de.set(0, d); dd.set(0, Math.pow(de.y / ds.y, scope.zoomSpeed)); dollyOut(dd.y); ds.copy(de); }
      scope.update();
    };
    const onUp = (e) => { ptrs.delete(e.pointerId); try { el.releasePointerCapture(e.pointerId); } catch (x) { /* */ } if (ptrs.size === 0) { state = 'none'; scope.dispatchEvent({ type: 'end' }); } else if (e.pointerType === 'touch' && ptrs.size === 1) { const a = [...ptrs.values()][0]; rs.set(a.clientX, a.clientY); state = 'rotate'; } };
    const onWheel = (e) => { if (!scope.enabled || !scope.enableZoom || (state !== 'none')) return; e.preventDefault(); if (e.deltaY < 0) dollyIn(zoomScale()); else if (e.deltaY > 0) dollyOut(zoomScale()); scope.update(); };
    const onCtx = (e) => { if (scope.enabled) e.preventDefault(); };
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointermove', onMove); el.addEventListener('pointerup', onUp); el.addEventListener('pointercancel', onUp); el.addEventListener('wheel', onWheel, { passive: false }); el.addEventListener('contextmenu', onCtx);
    this.dispose = () => { el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointermove', onMove); el.removeEventListener('pointerup', onUp); el.removeEventListener('pointercancel', onUp); el.removeEventListener('wheel', onWheel); el.removeEventListener('contextmenu', onCtx); };
    this.getPolarAngle = () => sph.phi; this.getAzimuthalAngle = () => sph.theta; this.getDistance = () => scope.object.position.distanceTo(scope.target);
    this.update();
  }
  addEventListener(t, f) { (this._l[t] = this._l[t] || []).push(f); } removeEventListener(t, f) { const a = this._l[t]; if (a) { const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); } }
  dispatchEvent(e) { const a = this._l[e.type]; if (a) for (const f of a.slice()) f(e); }
}
