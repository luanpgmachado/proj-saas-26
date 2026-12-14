// Cor estável por categoria (derivada do id, não da posição na lista).
// Paleta em harmonia com o brand LifeStack: o verde profundo e o âmbar do brand entram,
// os demais tons são terrosos e frios para separar bem as fatias. Evita o vermelho de saída
// e o verde médio de entrada (#147066) para não competir com essa semântica.
export const paletaCategorias = [
  "hsl(172, 69%, 18%)", // verde profundo (marca, #0E4D45)
  "hsl(37, 85%, 46%)", // âmbar (acento do brand, #D98E12)
  "hsl(214, 38%, 47%)", // azul ardósia
  "hsl(171, 50%, 48%)", // verde luminoso (brand, #3DB8A6)
  "hsl(315, 22%, 45%)", // ameixa
  "hsl(26, 58%, 41%)", // cobre
  "hsl(70, 38%, 38%)", // oliva
  "hsl(160, 8%, 52%)", // cinza esverdeado
];

export const corDaCategoria = (id: number) => paletaCategorias[Math.abs(id) % paletaCategorias.length];
