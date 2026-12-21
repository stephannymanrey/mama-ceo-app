const STUBS = {
  "@aws-sdk/client-dynamodb": new URL("./stubs/client-dynamodb.mjs", import.meta.url).href,
  "@aws-sdk/util-dynamodb": new URL("./stubs/util-dynamodb.mjs", import.meta.url).href,
};
export async function resolve(specifier, context, next) {
  if (STUBS[specifier]) return { url: STUBS[specifier], shortCircuit: true };
  return next(specifier, context);
}
