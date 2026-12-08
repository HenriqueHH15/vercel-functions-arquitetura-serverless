// Sem imports do Express: Request e Response são globais (Web Standard)
// no runtime do Vercel Functions / Next.js.

interface Produto {
    readonly id: number;
    nome: string;
    preco: number;
    estoque: number;
    descricao?: string;
}

const produtos: Produto[] = [
    { id: 1, nome: 'Notebook', preco: 3500, estoque: 10 },
    { id: 2, nome: 'Mouse', preco: 80, estoque: 50 },
    { id: 3, nome: 'Teclado', preco: 250, estoque: 30 },
    { id: 4, nome: 'Monitor', preco: 1200, estoque: 15 },
    { id: 5, nome: 'Mouse Pad', preco: 40, estoque: 100 },
    { id: 6, nome: 'Webcam', preco: 300, estoque: 0 },
];

enum StatusHttp {
    OK = 200,
    Criado = 201,
    SemConteudo = 204,
    RequisicaoInvalida = 400,
    NaoEncontrado = 404,
    MetodoNaoPermitido = 405,
    ConteudoMuitoGrande = 413,
    TipoNaoSuportado = 415,
    EntidadeInvalida = 422,
    ErroInterno = 500,
}

type CampoOrdenacao = 'nome' | 'preco' | 'estoque';
type Direcao = 'asc' | 'desc';

interface FiltrosProduto {
    busca?: string;
    precoMin?: number;
    precoMax?: number;
    ordem?: CampoOrdenacao;
    direcao: Direcao;
    pagina: number;
    limite: number;
}

interface Pagina<T> {
    dados: T[];
    total: number;
    pagina: number;
    limite: number;
}

// ---------- Leitura de parâmetros ----------

function lerTexto(valor: string | null): string | undefined {
    return valor !== null && valor.trim() !== '' ? valor.trim() : undefined;
}

function lerId(texto: string): number | undefined {
    const id = Number(texto);
    return Number.isInteger(id) && id > 0 ? id : undefined;
}

// Retorna undefined se ausente, NaN se inválido
function lerNumero(valor: string | null): number | undefined {
    const texto = lerTexto(valor);
    return texto === undefined ? undefined : Number(texto);
}

function lerInteiro(valor: string | null, padrao: number): number | undefined {
    const texto = lerTexto(valor);
    return texto === undefined ? padrao : lerId(texto);
}

// NÃO exporte isto: em route.ts do Next.js, só métodos HTTP (GET, POST...)
// e configs (runtime, dynamic, revalidate...) podem ser exportados.
const CAMPOS_ORDENACAO: readonly string[] = ['nome', 'preco', 'estoque'];

function ehCampoOrdenacao(valor: string): valor is CampoOrdenacao {
    return CAMPOS_ORDENACAO.includes(valor);
}

// Retorna os filtros válidos OU uma string com a mensagem de erro
function lerFiltros(params: URLSearchParams): FiltrosProduto | string {
    const pagina = lerInteiro(params.get('pagina'), 1);
    const limite = lerInteiro(params.get('limite'), 10);
    const precoMin = lerNumero(params.get('precoMin'));
    const precoMax = lerNumero(params.get('precoMax'));
    const ordem = lerTexto(params.get('ordem'));
    const direcao = lerTexto(params.get('direcao')) ?? 'asc';

    if (pagina === undefined || limite === undefined || limite > 100) {
        return 'pagina e limite devem ser inteiros positivos (limite máximo: 100)';
    }
    if (
        (precoMin !== undefined && !Number.isFinite(precoMin)) ||
        (precoMax !== undefined && !Number.isFinite(precoMax))
    ) {
        return 'precoMin e precoMax devem ser números';
    }
    if (precoMin !== undefined && precoMax !== undefined && precoMin > precoMax) {
        return 'precoMin não pode ser maior que precoMax';
    }
    if (ordem !== undefined && !ehCampoOrdenacao(ordem)) {
        return 'ordem deve ser nome, preco ou estoque';
    }
    if (direcao !== 'asc' && direcao !== 'desc') {
        return 'direcao deve ser asc ou desc';
    }

    return {
        busca: lerTexto(params.get('busca')),
        precoMin,
        precoMax,
        ordem: ordem as CampoOrdenacao | undefined,
        direcao,
        pagina,
        limite,
    };
}

// ---------- Regra de negócio ----------

function pesquisar(filtros: FiltrosProduto): Pagina<Produto> {
    // 1. Filtrar
    const resultado = produtos.filter((produto) => {
        if (filtros.busca && !produto.nome.toLowerCase().includes(filtros.busca.toLowerCase())) {
            return false;
        }
        if (filtros.precoMin !== undefined && produto.preco < filtros.precoMin) {
            return false;
        }
        if (filtros.precoMax !== undefined && produto.preco > filtros.precoMax) {
            return false;
        }
        return true; // faltava no original: sem isso o filter retornava sempre []
    });

    // 2. Ordenar
    if (filtros.ordem) {
        const campo = filtros.ordem;
        const fator = filtros.direcao === 'desc' ? -1 : 1;

        resultado.sort((a, b) => {
            if (a[campo] < b[campo]) return -1 * fator;
            if (a[campo] > b[campo]) return 1 * fator;
            return 0;
        });
    }

    // 3. Paginar
    const inicio = (filtros.pagina - 1) * filtros.limite;

    return {
        dados: resultado.slice(inicio, inicio + filtros.limite),
        total: resultado.length,
        pagina: filtros.pagina,
        limite: filtros.limite,
    };
}

// ---------- Handler ----------

function responderErro(status: StatusHttp, mensagem: string): Response {
    return Response.json({ erro: mensagem }, { status });
}

export async function GET(request: Request): Promise<Response> {
    try {
        const { searchParams } = new URL(request.url);
        const filtros = lerFiltros(searchParams);

        if (typeof filtros === 'string') {
            return responderErro(StatusHttp.RequisicaoInvalida, filtros);
        }

        return Response.json(pesquisar(filtros), { status: StatusHttp.OK });
    } catch (erro) {
        console.error(erro);
        return responderErro(StatusHttp.ErroInterno, 'Erro interno do servidor');
    }
}