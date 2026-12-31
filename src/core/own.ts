// `Object.hasOwn` needs iOS Safari 15.4+; the build targets older mobile WebViews too.
export const hasOwn = (o: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(o, key);
