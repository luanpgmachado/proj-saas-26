// Cor estável por categoria (derivada do id, não da posição na lista).
// Paleta em harmonia com o brand LifeStack: o verde profundo do brand entra e o âmbar não
// (é só acento). Os demais tons são terrosos e frios para separar bem as barras. Evita o vermelho de saída
// e o verde médio de entrada (#147066) para não competir com essa semântica.
export const paletaCategorias = [
  "hsl(172, 69%, 18%)", // verde profundo (marca, #0E4D45)
  "hsl(200, 35%, 38%)", // petróleo (o âmbar do brand fica reservado a acento, nunca categoria)
  "hsl(214, 38%, 47%)", // azul ardósia
  "hsl(171, 50%, 48%)", // verde luminoso (brand, #3DB8A6)
  "hsl(315, 22%, 45%)", // ameixa
  "hsl(26, 58%, 41%)", // cobre
  "hsl(70, 38%, 30%)", // oliva escuro (4,5:1+ no branco)
  "hsl(160, 8%, 52%)", // cinza esverdeado
];

export const corDaCategoria = (id: number) => paletaCategorias[Math.abs(id) % paletaCategorias.length];
