/**
 * Safe pure-TypeScript recursive-descent arithmetic evaluator for the accounting calculator.
 * Supports +, -, *, /, unary +/-, parentheses, decimals, and trailing % percentage values.
 */
export function evaluateCalculatorExpression(rawExpr: string): number | null {
  const cleaned = rawExpr
    .replace(/[×✕]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[−]/g, '-')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  if (!cleaned || !/^[0-9+\-*/().%]+$/.test(cleaned)) {
    return null;
  }

  let pos = 0;

  const peek = (): string | undefined => cleaned[pos];
  const consume = (): string => cleaned[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      if (op === '*') {
        left *= right;
      } else {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      }
    }
    return left;
  }

  function parseFactor(): number {
    if (peek() === '+') {
      consume();
      return parseFactor();
    }
    if (peek() === '-') {
      consume();
      return -parseFactor();
    }

    let val: number;
    if (peek() === '(') {
      consume();
      val = parseExpression();
      if (peek() !== ')') throw new Error('Unmatched parenthesis');
      consume();
    } else {
      const start = pos;
      let dotCount = 0;
      while (pos < cleaned.length) {
        const ch = cleaned[pos];
        if (ch >= '0' && ch <= '9') {
          pos += 1;
        } else if (ch === '.') {
          dotCount += 1;
          if (dotCount > 1) throw new Error('Invalid decimal');
          pos += 1;
        } else {
          break;
        }
      }
      if (pos === start) throw new Error('Expected number');
      const token = cleaned.slice(start, pos);
      if (token === '.') throw new Error('Invalid number');
      val = Number(token);
      if (!Number.isFinite(val)) throw new Error('Non-finite number');
    }

    while (peek() === '%') {
      consume();
      val /= 100;
    }

    return val;
  }

  try {
    const result = parseExpression();
    if (pos !== cleaned.length || !Number.isFinite(result)) {
      return null;
    }
    if (result === 0) return 0;
    return Number(result.toPrecision(12));
  } catch {
    return null;
  }
}
