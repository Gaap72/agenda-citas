export function puertoLibre(): Promise<number>;
export function encenderBd(opciones: { carpeta: string; puerto: number; base?: string; persistente?: boolean }): Promise<{ url: string; apagar: () => Promise<void> }>;
