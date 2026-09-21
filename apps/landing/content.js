import { emptyProject, activeView, createNote, createCluster, createRelation, assertProject, newView } from '../studio/src/core.js';

/** Authored teaching examples, not customer maps or AI-generated research. */
export const EXAMPLES = [
  {
    id: 'ideia', label: 'Um projeto', title: 'Como uma ideia sai do papel?',
    description: 'Da primeira pergunta aos acordos para fazer acontecer.',
    groups: [
      { title: 'Entender', color: '#85ACA4', units: [
        ['Pergunta central', 'O que estamos tentando fazer e para quem?', 'Descreva uma situação concreta, antes de escolher a solução.\n\nUma boa pergunta pode continuar aberta enquanto o mapa cresce.'],
        ['Contexto', 'O que já existe ao redor desta ideia?', 'Registre condições, restrições e tentativas anteriores.\n\n**Um mapa não começa do zero:** ele reúne o que já sabemos e torna as lacunas visíveis.'],
        ['Hipóteses', 'O que estamos supondo, mas ainda não verificamos?', 'Separe suposições de observações.\n\nConecte cada hipótese a uma forma de investigá-la.'],
        ['Referências', 'Que materiais ajudam a compreender a situação?', 'Guarde textos, exemplos e fontes.\n\nCada hexágono pode conter muito mais do que seu título: este texto é uma nota Markdown comum.']
      ]},
      { title: 'Experimentar', color: '#DDB66D', units: [
        ['Protótipo', 'Qual é a menor versão que permite experimentar?', 'Construa algo concreto o suficiente para ser usado, discutido e modificado.\n\nNão precisa antecipar o projeto inteiro.'],
        ['Teste pequeno', 'Como observar a ideia funcionando?', 'Defina um recorte, as condições do teste e o que será observado.\n\n**Este é um exemplo didático**, não uma receita universal de projetos.'],
        ['Aprendizados', 'O que mudou depois da experiência?', 'Registre o que funcionou, o que não funcionou e o que surpreendeu.\n\nUma relação com as hipóteses ajuda a mostrar o que precisa ser revisto.'],
        ['Próximo passo', 'O que faz sentido experimentar em seguida?', 'O próximo passo pode ser ampliar, reformular ou abandonar uma hipótese.\n\nReorganize o mapa para representar a nova situação.']
      ]},
      { title: 'Fazer junto', color: '#CD9484', units: [
        ['Pessoas', 'Quem participa e quem é afetado?', 'Identifique diferentes participantes e suas relações com o projeto.\n\nParticipar de uma conversa não é o mesmo que poder decidir.'],
        ['Recursos', 'Que tempo, meios e condições estão disponíveis?', 'Torne visíveis as condições materiais do trabalho.\n\nUma ideia pode ser interessante e ainda não ter condições de execução.'],
        ['Acordos', 'Como vamos distribuir decisões e responsabilidades?', 'Explicite quem pode decidir o quê e como os acordos podem mudar.\n\nConecte acordos às pessoas e às condições que os sustentam.'],
        ['Encontros', 'Onde o trabalho é discutido e ajustado?', 'Um encontro pode servir para investigar, decidir ou revisar uma experiência.\n\nRegistre o que mudou no mapa, sem reduzir tudo a uma lista de tarefas.']
      ]}
    ]
  },
  {
    id: 'pesquisa', label: 'Uma pesquisa', title: 'Como organizar uma pesquisa?',
    description: 'Perguntas, fontes e interpretações no mesmo espaço.',
    groups: [
      { title: 'Investigar', color: '#85ACA4', units: [
        ['Questão', 'Que questão orienta esta investigação?', 'Delimite o que você está tentando compreender. A pergunta pode mudar durante a pesquisa.'],
        ['Recorte', 'Que contexto e período serão considerados?', 'Registre as fronteiras escolhidas e o que ficou de fora.'],
        ['Lacunas', 'O que ainda não sabemos?', 'Uma lacuna no mapa também é informação. Ela pode orientar a próxima busca.'],
        ['Método', 'Como os materiais serão reunidos e interpretados?', 'Explicite critérios, procedimentos e limites da investigação.']
      ]},
      { title: 'Reunir', color: '#DDB66D', units: [
        ['Textos', 'Artigos, livros e documentos relevantes.', 'Cada texto pode ter sua própria nota, referências e conexões.'],
        ['Entrevistas', 'Relatos situados, com suas condições de produção.', 'Registre contexto, consentimento e limites do material. Não transforme um relato isolado em regra geral.'],
        ['Observações', 'Registros do que foi observado.', 'Distinga o registro da interpretação que você constrói a partir dele.'],
        ['Fontes', 'De onde vem cada afirmação?', 'Vincule argumentos aos materiais que permitem examiná-los.']
      ]},
      { title: 'Interpretar', color: '#CD9484', units: [
        ['Conceitos', 'Ideias que ajudam a ler os materiais.', 'Aproxime conceitos, contraste usos e torne suas relações explícitas.'],
        ['Divergências', 'Onde aparecem interpretações diferentes?', 'Mantenha as diferenças visíveis, sem forçar uma síntese prematura.'],
        ['Argumentos', 'Como as interpretações são sustentadas?', 'Conecte argumentos às fontes e aos limites da investigação.'],
        ['Novas questões', 'O que a pesquisa abriu?', 'Uma investigação também produz perguntas que não estavam no começo.']
      ]}
    ]
  },
  {
    id: 'encontro', label: 'Um encontro', title: 'Como construir um encontro?',
    description: 'Participantes, escolhas e condições que precisam conversar.',
    groups: [
      { title: 'Propósito', color: '#85ACA4', units: [
        ['Tema', 'O que reúne as pessoas?', 'Nomeie o assunto, sem definir de antemão todas as conclusões.'],
        ['Questões', 'Que perguntas merecem uma conversa?', 'Reúna perguntas reais de quem vai participar.'],
        ['Participantes', 'Quem precisa estar e quem costuma ficar de fora?', 'Pense no acesso ao encontro e nas condições para participar.'],
        ['Expectativas', 'O que cada pessoa espera deste espaço?', 'Expectativas diferentes podem coexistir. Torne-as discutíveis.']
      ]},
      { title: 'Experiência', color: '#DDB66D', units: [
        ['Conversas', 'Como haverá espaço para diferentes vozes?', 'Escolha formatos a partir do propósito, não apenas da quantidade de pessoas.'],
        ['Atividades', 'O que será feito em conjunto?', 'Descreva ações concretas e o que elas permitem explorar.'],
        ['Pausas', 'Que ritmo permite participar?', 'Inclua intervalos e formas diferentes de acompanhar o encontro.'],
        ['Registros', 'O que será guardado depois?', 'Combine o que registrar, quem poderá acessar e como o material será usado.']
      ]},
      { title: 'Condições', color: '#CD9484', units: [
        ['Espaço', 'Onde o encontro acontece?', 'O espaço pode ser físico, remoto ou híbrido. Cada escolha muda as condições de participação.'],
        ['Tempo', 'Que disponibilidade existe?', 'Duração, horário e preparação fazem parte do desenho do encontro.'],
        ['Acesso', 'Quais barreiras precisam ser consideradas?', 'Verifique linguagem, acessibilidade, deslocamento e recursos necessários.'],
        ['Acordos', 'Como cuidar do trabalho coletivo?', 'Explicite decisões, responsabilidades e os limites do encontro.']
      ]}
    ]
  }
];

const CENTERS = [{q:-4,r:0}, {q:0,r:0}, {q:4,r:0}];
const PETALS = [{q:0,r:0},{q:1,r:0},{q:0,r:1},{q:1,r:-1}];

export function createExample(id = 'ideia') {
  const example = EXAMPLES.find(item => item.id === id) || EXAMPLES[0];
  const p = emptyProject(example.title);
  p.meta.id = `landing-${example.id}`;
  p.meta.date = '2026-09-21';
  p.meta.description = example.description;
  p.meta.author = 'Ravi Resck · exemplo didático';
  p['x-landing-example'] = example.id;
  const v = activeView(p);
  v.id = 'leitura-territorios'; p.activeView = v.id;
  v.title = 'Territórios';
  v.preferences.autoGroup = false;
  example.groups.forEach((group, gi) => {
    const notes = group.units.map(([title, summary, body], ni) => {
      const pos = {q:CENTERS[gi].q + PETALS[ni].q, r:CENTERS[gi].r + PETALS[ni].r};
      return createNote(p, { id:`${example.id}-${gi}-${ni}`, title, summary, body,
        ...pos, x:(gi + 1)/4 + ni*.025, y:(ni+1)/5, tags:[group.title.toLowerCase()] });
    });
    const cluster = createCluster(p, notes.map(n => n.id), group.title, group.color);
    cluster.id = `${example.id}-territory-${gi}`;
    for (const note of notes) p.memberships[note.id] = cluster.id;
    cluster.summary = `Um agrupamento de ideias sobre ${group.title.toLowerCase()}.`;
    cluster.body = 'Um território reúne unidades. Você pode arrastar seu título para mover o conjunto, sem perder as relações.';
  });
  createRelation(p, {type:'cluster',id:p.clusters[0].id}, {type:'cluster',id:p.clusters[1].id}, 'curve', 'orienta');
  createRelation(p, {type:'cluster',id:p.clusters[2].id}, {type:'cluster',id:p.clusters[1].id}, 'curve', 'sustenta');
  createRelation(p, {type:'hex',id:p.notes[6].id}, {type:'hex',id:p.notes[2].id}, 'curve', 'reformula');
  p.relations.forEach((relation, index) => { relation.id = `${example.id}-relation-${index}`; });
  return assertProject(p);
}

/** Each reading owns positions; switching never copies or rewrites note content. */
export function setReading(project, grammar) {
  if (!['territories', 'mosaic', 'axes'].includes(grammar)) throw new Error('Leitura inválida.');
  let view = project.views.find(v => v.grammar === grammar);
  if (!view) {
    view = newView({territories:'Territórios',mosaic:'Mosaico',axes:'Eixos X/Y'}[grammar], grammar);
    const previous = activeView(project);
    view.preferences.autoGroup = false;
    view.preferences.hulls = grammar === 'territories';
    view.axes.x = {...view.axes.x, label:'Mais concreto → mais aberto', low:'Concreto',high:'Aberto'};
    view.axes.y = {...view.axes.y, label:'Individual → coletivo', low:'Individual',high:'Coletivo'};
    project.notes.forEach((note, index) => {
      const pos = previous.positions[note.id];
      view.positions[note.id] = grammar === 'mosaic'
        ? {q:index%4 - 2 - Math.floor(index/4), r:Math.floor(index/4), x:pos.x,y:pos.y}
        : {...pos};
    });
    project.views.push(view);
  }
  project.activeView = view.id;
  return view;
}

export function addGuidedExample(project) {
  if (project.notes.some(n => n.id === 'demo-criterios')) return false;
  const group = project.clusters[1];
  const note = createNote(project, {
    id:'demo-criterios', title:'Critérios de teste', q:1, r:1, x:.8,y:.7,
    summary:'Como vamos reconhecer o que esta experiência nos ensinou?',
    body:'Esta unidade foi acrescentada por uma **demonstração pré-definida** de uma ação de agente. Nenhum modelo de IA foi chamado.\n\nEm uma conexão real, um agente pode propor conteúdo, ler o mapa e realizar alterações autorizadas. A revisão humana continua importante.',
    tags:['exemplo guiado']
  });
  if (group) project.memberships[note.id] = group.id;
  createRelation(project, {type:'hex',id:note.id}, {type:'hex',id:project.notes[5].id}, 'curve', 'orienta o teste');
  return true;
}
