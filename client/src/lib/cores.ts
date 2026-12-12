// Cor estável por categoria (derivada do id, não da posição na lista).
// Evita vermelho/verde para não competir com a semântica de saída/entrada.
export const paletaCategorias = [
  "hsl(221, 83%, 53%)", // azul (marca)
  "hsl(262, 60%, 55%)", // violeta
  "hsl(188, 78%, 33%)", // ciano
  "hsl(32, 90%, 45%)", // âmbar
  "hsl(322, 65%, 50%)", // magenta
  "hsl(84, 55%, 36%)", // oliva
  "hsl(215, 16%, 47%)", // cinza
  "hsl(12, 70%, 48%)", // terracota
];

export const corDaCategoria = (id: number) => paletaCategorias[Math.abs(id) % paletaCategorias.length];
