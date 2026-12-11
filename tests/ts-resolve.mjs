// Lets the tests import app files that use extensionless imports
// ("./lobbyMath" instead of "./lobbyMath.ts"), the way Next.js resolves them.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (!specifier.startsWith('.') || /\.[a-z]+$/i.test(specifier)) throw err;
    for (const ext of ['.ts', '.tsx']) {
      try { return await next(specifier + ext, context); } catch { /* try the next */ }
    }
    throw err;
  }
}
