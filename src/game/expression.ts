/**
 * Safe evaluator for the small expression language used in the game data:
 *   stat formulas  "Cx16", "(3xC)/2", "[Math.floor(21xC/2)]", "Hx2"
 *   rule triggers  "R == 3", "R > 1 && R % 4 == 1", "true"
 *   figure checks  "N % 2 == 1", "HP <= H/2", ">=67" (with a left operand prepended)
 * Never uses eval. Unknown variables or syntax throw.
 */

export type Vars = Record<string, number>;

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
};

const TOKEN = /\s*(\d+(?:\.\d+)?|[A-Za-z_][A-Za-z_0-9]*|==|!=|<=|>=|&&|\|\||[+\-*/%()<>!,])/y;

function tokenize(src: string): string[] {
  const tokens: string[] = [];
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while (TOKEN.lastIndex < src.length && (m = TOKEN.exec(src))) tokens.push(m[1]);
  if (src.slice(TOKEN.lastIndex).trim()) throw new Error(`Cannot parse "${src}"`);
  return tokens;
}

export function evaluate(source: string | number | boolean, vars: Vars = {}): number {
  if (typeof source === 'number') return source;
  if (typeof source === 'boolean') return source ? 1 : 0;

  let src = source.trim();
  const bracketed = src.match(/^\[(.*)\]$/);
  if (bracketed) src = bracketed[1];
  // "x" is used as multiplication between operands: 3xC, Cx16, (C/2)x3
  src = src.replace(/Math\./g, '').replace(/(?<=[\dA-Z)])\s*x\s*(?=[\dA-Z(])/g, '*');

  const tokens = tokenize(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expect = (t: string) => {
    if (next() !== t) throw new Error(`Expected ${t} in "${source}"`);
  };

  const primary = (): number => {
    const t = next();
    if (t === undefined) throw new Error(`Unexpected end of "${source}"`);
    if (t === '(') {
      const v = or();
      expect(')');
      return v;
    }
    if (t === '-') return -primary();
    if (t === '+') return primary();
    if (t === '!') return primary() ? 0 : 1;
    if (/^\d/.test(t)) return Number(t);
    if (t === 'true') return 1;
    if (t === 'false') return 0;
    if (t in FUNCTIONS && peek() === '(') {
      next();
      const args = [or()];
      while (peek() === ',') {
        next();
        args.push(or());
      }
      expect(')');
      return FUNCTIONS[t](...args);
    }
    if (t in vars) return vars[t];
    throw new Error(`Unknown variable ${t} in "${source}"`);
  };
  const mul = (): number => {
    let v = primary();
    for (let op = peek(); op === '*' || op === '/' || op === '%'; op = peek()) {
      next();
      const r = primary();
      v = op === '*' ? v * r : op === '/' ? v / r : v % r;
    }
    return v;
  };
  const add = (): number => {
    let v = mul();
    for (let op = peek(); op === '+' || op === '-'; op = peek()) {
      next();
      v = op === '+' ? v + mul() : v - mul();
    }
    return v;
  };
  const cmp = (): number => {
    let v = add();
    for (let op = peek(); op && ['==', '!=', '<', '>', '<=', '>='].includes(op); op = peek()) {
      next();
      const r = add();
      const res = op === '==' ? v === r : op === '!=' ? v !== r : op === '<' ? v < r : op === '>' ? v > r : op === '<=' ? v <= r : v >= r;
      v = res ? 1 : 0;
    }
    return v;
  };
  const and = (): number => {
    let v = cmp();
    while (peek() === '&&') {
      next();
      const r = cmp();
      v = v && r ? 1 : 0;
    }
    return v;
  };
  const or = (): number => {
    let v = and();
    while (peek() === '||') {
      next();
      const r = and();
      v = v || r ? 1 : 0;
    }
    return v;
  };

  const result = or();
  if (pos !== tokens.length) throw new Error(`Unexpected "${tokens[pos]}" in "${source}"`);
  return result;
}

/** Like evaluate(), but returns `fallback` instead of throwing. */
export function tryEvaluate(source: string | number | boolean, vars: Vars, fallback = NaN): number {
  try {
    const v = evaluate(source, vars);
    return Number.isFinite(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
