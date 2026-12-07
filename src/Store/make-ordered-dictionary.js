/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function makeOrderedDictionary(idGetter, { maxItems = 0 } = {}) {
    const array = [];
    const dict = {};
    const trimFromStart = () => {
        while (maxItems > 0 && array.length > maxItems) {
            const removed = array.shift();
            if (removed) {
                delete dict[idGetter(removed)];
            }
        }
    };
    const trimFromEnd = () => {
        while (maxItems > 0 && array.length > maxItems) {
            const removed = array.pop();
            if (removed) {
                delete dict[idGetter(removed)];
            }
        }
    };
    const get = (id) => dict[id];
    const update = (item) => {
        const id = idGetter(item);
        const idx = array.findIndex(i => idGetter(i) === id);
        if (idx >= 0) {
            array[idx] = item;
            dict[id] = item;
        }
        return false;
    };
    const upsert = (item, mode) => {
        const id = idGetter(item);
        if (get(id)) {
            update(item);
        }
        else {
            if (mode === 'append') {
                array.push(item);
                trimFromStart();
            }
            else {
                array.splice(0, 0, item);
                trimFromEnd();
            }
            dict[id] = item;
        }
    };
    const remove = (item) => {
        const id = idGetter(item);
        const idx = array.findIndex(i => idGetter(i) === id);
        if (idx >= 0) {
            array.splice(idx, 1);
            delete dict[id];
            return true;
        }
        return false;
    };
    return {
        array,
        get,
        upsert,
        update,
        remove,
        updateAssign: (id, update) => {
            const item = get(id);
            if (item) {
                Object.assign(item, update);
                delete dict[id];
                dict[idGetter(item)] = item;
                return true;
            }
            return false;
        },
        clear: () => {
            array.splice(0, array.length);
            for (const key of Object.keys(dict)) {
                delete dict[key];
            }
        },
        filter: (contain) => {
            let i = 0;
            while (i < array.length) {
                if (!contain(array[i])) {
                    delete dict[idGetter(array[i])];
                    array.splice(i, 1);
                }
                else {
                    i += 1;
                }
            }
        },
        toJSON: () => array,
        fromJSON: (newItems) => {
            array.splice(0, array.length, ...newItems);
            trimFromStart();
        }
    };
}
