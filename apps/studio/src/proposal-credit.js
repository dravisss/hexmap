// The copy has its own revision sequence. Only count confirmed edits in this
// review, never every invitee or whoever happened to be online at review time.
export async function proposalAuthors(previous, revision, page) {
    const authors = new Map();
    let remaining = revision, cursor = revision + 1;
    while (remaining > previous) {
        const { items, nextCursor } = await page(cursor);
        for (const item of items) {
            if (item.revision <= previous || item.revision > revision) continue;
            if (item.revision !== remaining) break;
            remaining--;
            if (!authors.has(item.actorId)) authors.set(item.actorId, item.displayName);
        }
        if (remaining <= previous || nextCursor == null || nextCursor >= cursor) break;
        cursor = nextCursor;
    }
    if (remaining !== previous || !authors.size)
        throw new Error('Não foi possível confirmar a autoria. Confira a proposta novamente.');
    return [...authors.values()];
}

export function acceptanceLabel(names) {
    const list = new Intl.ListFormat('pt-BR');
    const clean = names.map(name => name.replace(/\s+/g, ' ').trim());
    for (let count = Math.min(8, clean.length); count > 0; count--) {
        const shown = clean.slice(0, count);
        if (count < clean.length) shown.push('mais ' + (clean.length - count));
        const label = 'Aceitou proposta de ' + list.format(shown);
        if (label.length <= 160) return label;
    }
    return 'Aceitou proposta de ' + Array.from(clean[0]).slice(0,60).join('') + '…';
}
