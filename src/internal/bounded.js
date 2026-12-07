export const resolvePositive = (value, fallback, name = 'value') => {
    if (value === undefined || value === null) {
        return fallback;
    }
    const number = Number(value);
    if (!Number.isInteger(number) || number <= 0) {
        throw new Error(`${name} must be a positive integer`);
    }
    return number;
};

export const setBoundedMapEntry = (map, key, value, maxEntries, onEvict) => {
    map.delete(key);
    map.set(key, value);
    while (maxEntries > 0 && map.size > maxEntries) {
        const oldest = map.entries().next().value;
        if (!oldest) {
            break;
        }
        map.delete(oldest[0]);
        onEvict?.(oldest[0], oldest[1]);
    }
};

export const setBoundedObjectEntry = (object, key, value, maxEntries, onEvict) => {
    if (!(key in object)) {
        while (maxEntries > 0 && Object.keys(object).length >= maxEntries) {
            const oldest = Object.keys(object)[0];
            const oldValue = object[oldest];
            delete object[oldest];
            onEvict?.(oldest, oldValue);
        }
    }
    object[key] = value;
};

export const trimObjectToLimit = (object, maxEntries, onEvict) => {
    while (maxEntries > 0 && Object.keys(object).length > maxEntries) {
        const oldest = Object.keys(object)[0];
        const oldValue = object[oldest];
        delete object[oldest];
        onEvict?.(oldest, oldValue);
    }
};
