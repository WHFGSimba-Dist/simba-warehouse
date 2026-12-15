// Pembuat form dari spesifikasi + tampilan error per kolom dari server (error.fields)
import { h, clear, fill, add } from './dom.js';

/**
 * buildForm(spec, values) → { el, get(), setErrors(fields), clearErrors() }
 * spec: [{ name, label, type, required, options:[{value,label}], help, full, placeholder, max, inputmode, readonly }]
 */
export function buildForm(spec, values = {}) {
  const fields = {};
  const el = h('div', { class: 'form-grid' });
  spec.forEach((f) => {
    let input;
    const v = values[f.name];
    if (f.type === 'select') {
      input = h('select', { class: 'select', name: f.name, disabled: f.readonly || null },
        h('option', { value: '' }, 'Silakan Pilih'),
        (f.options || []).map((o) => h('option', { value: o.value, selected: String(o.value) === String(v ?? '') || null }, o.label)));
    } else if (f.type === 'checkbox') {
      input = h('input', { type: 'checkbox', name: f.name, checked: !!v || null, disabled: f.readonly || null });
      const lab = h('label', { class: 'check' + (f.full ? ' full' : '') }, input, h('span', null, f.label));
      add(el, lab);
      fields[f.name] = { input, f, wrap: lab, msg: h('div') };
      return;
    } else if (f.type === 'textarea') {
      input = h('textarea', { class: 'textarea', name: f.name, rows: 3, maxlength: f.max || 1000, placeholder: f.placeholder || null, readonly: f.readonly || null });
      input.value = v ?? '';
    } else {
      input = h('input', {
        class: 'input', name: f.name, type: f.type || 'text', maxlength: f.max || null, placeholder: f.placeholder || null,
        inputmode: f.inputmode || (f.type === 'number' ? 'decimal' : null), readonly: f.readonly || null, step: f.type === 'number' ? 'any' : null,
        autocomplete: f.autocomplete || 'off'
      });
      input.value = v ?? '';
    }
    const msg = h('div', { class: 'msg', role: 'alert' });
    const wrap = h('label', { class: 'field' + (f.full ? ' full' : '') },
      h('span', null, f.label, f.required ? [' ', h('i', null, '*')] : null), input, f.help ? h('div', { class: 'help' }, f.help) : null, msg);
    add(el, wrap);
    fields[f.name] = { input, f, wrap, msg };
  });
  return {
    el,
    get() {
      const out = {};
      Object.entries(fields).forEach(([k, { input, f }]) => {
        if (f.type === 'checkbox') out[k] = input.checked;
        else if (f.type === 'number') out[k] = input.value === '' ? null : Number(input.value);
        else out[k] = input.value;
      });
      return out;
    },
    setErrors(errs) {
      this.clearErrors();
      let first = null;
      Object.entries(errs || {}).forEach(([k, m]) => {
        const fd = fields[k];
        if (!fd) return;
        fd.wrap.classList.add('err'); fill(fd.msg, m);
        if (!first) first = fd.input;
      });
      if (first) first.focus();
      return !!first;
    },
    clearErrors() { Object.values(fields).forEach((fd) => { fd.wrap.classList.remove('err'); clear(fd.msg); }); },
    validateRequired() {
      const errs = {};
      Object.entries(fields).forEach(([k, { input, f }]) => {
        if (f.required && f.type !== 'checkbox' && String(input.value).trim() === '') errs[k] = (f.type === 'select' ? 'Silakan pilih ' : '') + f.label + (f.type === 'select' ? '.' : ' wajib diisi.');
      });
      return this.setErrors(errs) ? errs : null;
    }
  };
}
