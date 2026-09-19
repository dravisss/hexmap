import { emptyProject, createNote, createCluster, createRelation, createAnnotation, duplicateView, activeView, assertProject } from './core.js';
import { canonicalDemo } from './compat.js';
const groups = [
    { title: 'Trabalho', color: '#C99068', center: [-1, 0], description: 'Como o trabalho é dividido, reconhecido e sustentado no cotidiano.', notes: [['Trabalho real', 'O que acontece entre a prescrição e a atividade.'], ['Papéis', 'Responsabilidades legíveis, sem reduzir pessoas a cargos.'], ['Autonomia', 'Condições materiais e direitos para decidir sobre o trabalho.'], ['Carga invisível', 'Coordenação, cuidado e reparos que não entram na conta.'], ['Saber situado', 'Conhecimento que nasce da prática e de suas contradições.'], ['Divisão do trabalho', 'Quem executa, quem concebe e quem recebe reconhecimento.']] },
    { title: 'Governança', color: '#AAB9C9', center: [4, 0], description: 'Quem pode decidir, com quais limites e por quais processos de contestação.', notes: [['Direitos decisórios', 'A distribuição concreta da capacidade de decidir.'], ['Acordos vivos', 'Regras que podem ser examinadas e revisadas.'], ['Prestação de contas', 'Responder por efeitos sem transformar tudo em vigilância.'], ['Dissenso', 'A possibilidade de discordar sem perder o lugar.'], ['Mandatos', 'Autoridade delimitada, temporária e revisável.']] },
    { title: 'Tecnologia', color: '#9BA184', center: [9, 0], description: 'Infraestruturas que ampliam e restringem possibilidades de ação.', notes: [['Automação', 'O que é automatizado, por quem e para beneficiar quem.'], ['Infraestrutura', 'Dependências técnicas que organizam o trabalho.'], ['Acesso e controle', 'Permissões não são apenas uma configuração técnica.'], ['Interoperabilidade', 'A capacidade de mudar de ferramenta sem perder o trabalho.'], ['Memória técnica', 'Documentar escolhas e manter o conhecimento disponível.']] },
    { title: 'Coordenação', color: '#B7A97D', center: [-3, 5], description: 'Como diferenças, interdependências e ritmos encontram condições de composição.', notes: [['Interdependências', 'O trabalho de uma pessoa cria condições para o de outra.'], ['Ritmos de trabalho', 'Cadências que protegem tempo e tornam dependências visíveis.'], ['Tensões', 'Sinais de incompatibilidades entre condições e possibilidades.'], ['Fronteiras', 'Interfaces entre grupos, práticas e responsabilidades.'], ['Ajuste mútuo', 'Coordenação que não depende de autorização para cada ação.']] },
    { title: 'Informação', color: '#A79DAE', center: [2, 5], description: 'A circulação de conhecimento, seus critérios de legitimidade e suas ausências.', notes: [['Visibilidade', 'O que pode ser visto, por quem e em qual contexto.'], ['Memória coletiva', 'Registros que permitem retomar o raciocínio, não só decisões.'], ['Narrativas', 'As histórias que legitimam práticas e silenciam alternativas.'], ['Métricas', 'Medidas que iluminam uma parte e deixam outra no escuro.'], ['Contexto', 'Condições necessárias para interpretar uma informação.']] },
    { title: 'Recursos', color: '#9BB4B1', center: [7, 5], description: 'A distribuição de tempo, orçamento e meios de sustentar o trabalho.', notes: [['Tempo protegido', 'Espaço real para aprender, cuidar e mudar a estrutura.'], ['Orçamento', 'Decisões sobre a distribuição dos meios de agir.'], ['Capacidade', 'Recursos disponíveis diante dos compromissos assumidos.'], ['Reciprocidade', 'Como custos e benefícios circulam entre participantes.']] }
];
const offsets = [[0, 0], [0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
export function demoProject() {
    return canonicalDemo();
    /* The original V2 demonstration remains below as reference for templates. */
    const p = emptyProject('Organizações em movimento');
    p.meta.description = 'Um atlas para investigar as estruturas que organizam o trabalho — e as possibilidades de transformá-las.';
    p.meta.author = 'HexMap Studio';
    p.meta.license = 'CC BY 4.0';
    p.meta.origin = 'Mapa demonstrativo · conteúdo ilustrativo';
    p.meta.date = '2026-09-19';
    p.fieldDefs = [{ key: 'situacao', label: 'Situação', type: 'select', options: ['Hipótese', 'Em observação', 'Em discussão'] }, { key: 'potencial', label: 'Potencial de intervenção', type: 'number' }, { key: 'observacoes', label: 'Notas de campo', type: 'longtext' }, { key: 'revisado', label: 'Revisado em grupo', type: 'boolean' }];
    const lookup = {};
    for (let gi = 0; gi < groups.length; gi++) {
        const group = groups[gi], ids = [];
        for (let i = 0; i < group.notes.length; i++) {
            const [title, summary] = group.notes[i];
            const n = createNote(p, { id: `n-${gi + 1}-${i + 1}`, title, summary, q: group.center[0] + offsets[i][0], r: group.center[1] + offsets[i][1], x: .1 + ((gi * 3 + i * 7) % 29) / 35, y: .12 + ((gi * 5 + i * 3) % 24) / 30, tags: [group.title.toLowerCase(), i === 0 ? 'ponto de partida' : 'leitura estrutural'], fields: { situacao: i % 2 ? 'Em observação' : 'Hipótese', potencial: 20 + ((gi * 17 + i * 13) % 75), revisado: i === 0 }, body: `## O que estamos olhando\n\n${summary} Este é um ponto de entrada para observar uma organização concreta, não uma categoria capaz de explicá-la sozinha.\n\n## Observar no cotidiano\n\n- Identificar quem tem acesso aos meios necessários para agir.\n- Examinar o que precisa de autorização e o que pode ser decidido localmente.\n- Registrar situações em que a regra declarada diverge da prática.\n\n> Uma hipótese ganha força quando podemos descrever a situação que a sustenta — e também o que a colocaria em dúvida.\n\n## Possibilidades de intervenção\n\nTrabalhar sobre **regras, recursos e relações** que produzem a situação, evitando reduzir um problema estrutural a uma característica individual.\n\nEste conteúdo é demonstrativo. Substitua-o por notas de campo, documentos, entrevistas e outras fontes do seu projeto.` });
            ids.push(n.id);
            lookup[title] = n.id;
        }
        const c = createCluster(p, ids, group.title, group.color);
        c.id = `c-${gi + 1}`;
        for (const id of ids)
            p.memberships[id] = c.id;
        c.description = group.description;
        c.summary = group.description;
        c.body = `## Campo de investigação\n\n${group.description}\n\nEste território reúne ${ids.length} unidades que podem ser investigadas em conjunto. **O pertencimento é conceitual:** a posição de uma unidade pode mudar sem que ela deixe de fazer parte deste grupo.\n\n## Ler as conexões\n\nAs relações de entrada e saída explicitam uma hipótese sobre como este campo se articula com os demais. Elas não são determinadas pela proximidade das células.\n\n## Produzir outra leitura\n\nCrie uma leitura nomeada para experimentar outra distribuição espacial com os mesmos textos.`;
    }
    const d = p.notes.find(n => n.title === 'Direitos decisórios');
    d.body = `## Decidir é uma capacidade distribuída\n\nNão basta dizer que uma equipe tem autonomia. É preciso observar **quais decisões ela pode tomar**, quais recursos controla e como uma decisão pode ser contestada.\n\nA diferença entre consultar, recomendar, consentir e decidir muda o que as pessoas podem fazer no cotidiano. Quando essas diferenças ficam implícitas, a autoridade tende a reaparecer como exceção, influência pessoal ou veto informal.\n\n> Autonomia declarada sem acesso a informação, orçamento e direitos decisórios pode apenas transferir responsabilidade sem transferir poder.\n\n## Um caso para investigar\n\nUma equipe pode reorganizar sua rotina, mas não pode alterar o prazo assumido por outra instância. Ela responde pelo atraso sem participar da decisão que o produz.\n\nNesse caso, o problema não é uma “falta de protagonismo”. Há uma **separação entre decidir e responder pelas consequências**.\n\n## Tornar a estrutura examinável\n\n1. Registrar quais decisões a equipe efetivamente toma.\n2. Identificar vetos, dependências de autorização e exceções.\n3. Distinguir consulta de consentimento e decisão.\n4. Definir como os acordos podem ser revistos.\n\n## Conexões para aprofundar\n\nA leitura conjunta de [[Autonomia]], [[Orçamento]] e [[Prestação de contas]] ajuda a examinar essas condições.\n\n**Pergunta de campo:** que decisão deixou de ser tomada porque a autoridade para tomá-la era ambígua?\n\n---\n\n*Nota demonstrativa. O exemplo é ilustrativo, não um relato de pesquisa empírica.*`;
    const c = (i) => ({ type: 'cluster', id: `c-${i}` }), h = title => ({ type: 'hex', id: lookup[title] });
    createRelation(p, c(1), c(2), 'curve', 'disputa decisões');
    createRelation(p, c(2), c(3), 'curve', 'define limites');
    createRelation(p, c(1), c(4), 'curve', 'cria dependências');
    createRelation(p, c(4), c(5), 'curve', 'torna visível');
    createRelation(p, c(5), c(6), 'curve', 'orienta distribuição');
    createRelation(p, c(6), c(3), 'curve', 'sustenta');
    createRelation(p, h('Direitos decisórios'), h('Acordos vivos'), 'edge', 'formaliza');
    createAnnotation(p, { id: 'a-hipotese', title: 'HIPÓTESE DE TRABALHO', body: 'Mudar as condições de agir.\nNão apenas os comportamentos.', x: 660, y: 145, width: 245, size: 23, variant: 'editorial' });
    const v = activeView(p);
    v.title = 'Uma leitura estrutural';
    p['x-demo'] = true;
    const axes = duplicateView(p, 'Possibilidades de intervenção');
    axes.grammar = 'axes';
    axes.preferences.hulls = false;
    axes.axes.x = { label: 'Potencial de intervenção', min: 0, max: 100, low: 'Menor', high: 'Maior', field: 'potencial' };
    axes.axes.y = { label: 'Condições disponíveis', min: 0, max: 100, low: 'Restritas', high: 'Favoráveis', field: '' };
    p.activeView = v.id;
    return assertProject(p);
}
export function templateProject(kind) { if (kind === 'demo')
    return demoProject(); if (kind === 'empty')
    return emptyProject(); const p = emptyProject(kind === 'journey' ? 'Um percurso em construção' : kind === 'library' ? 'Biblioteca em movimento' : 'Um sistema em investigação', kind === 'journey' ? 'mosaic' : 'territories'); p.meta.description = kind === 'journey' ? 'Um caminho feito de unidades conectadas.' : kind === 'library' ? 'Notas independentes, múltiplas possibilidades de leitura.' : 'Um primeiro campo de investigação sobre relações e condições.'; const labels = kind === 'journey' ? ['Chegada', 'Exploração', 'Encontro', 'Experimento', 'Retomada'] : kind === 'library' ? ['Uma nota de campo', 'Uma referência', 'Uma hipótese'] : ['Situação observada', 'Condições', 'Consequências', 'Possibilidades']; const ids = []; labels.forEach((title, i) => { const n = createNote(p, { title, q: i, r: 0, summary: 'Abra esta unidade para desenvolver o conteúdo.', body: `## ${title}\n\nDescreva uma situação concreta e registre suas fontes.\n\n## Relações a investigar\n\nUse o mapa para tornar conexões explícitas.` }); ids.push(n.id); if (kind === 'journey' && i)
    createRelation(p, { type: 'hex', id: ids[i - 1] }, { type: 'hex', id: n.id }, 'edge'); }); if (kind === 'system')
    createCluster(p, ids, 'Campo de investigação'); return assertProject(p); }
