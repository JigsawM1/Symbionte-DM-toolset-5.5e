import { describe, it, expect } from "vitest";
import { construirBuildClase, aplicarBuildClaseAPersonaje } from "./clases/buildClase";
import { PERSONAJE_POR_DEFECTO } from "@/constantes/personajeConstantes";
import { evaluarEfectosRasgosActivos } from "./rasgos/evaluadorExpresionesRasgos";
import {
  calcularDefensaSinArmaduraRasgos,
  tieneMedioBonoHabilidades,
  obtenerCompetenciasExtraRasgos
} from "./evaluadorEfectosRasgos";
import { evaluarAtaqueDesarmadoEspecial } from "./rasgos/evaluadorCombateRasgos";
import { calcularAtaqueDesarmado } from "./calculadorAtaqueDesarmado";
import {
  obtenerConjurosOtorgadosPorRasgos,
  tieneConjuroGratuitoActivo
} from "./rasgos/evaluadorConjurosRasgos";
import { conjuroEnAmpliacion } from "./rasgos/ampliacionesListaConjuros";
import { restaurarUsosIniciativa, resolverIniciativaOpcional } from "./rasgos/iniciativaOpcionalRasgos";
import { operarRecursoRasgo } from "./rasgos/conversionRecursosRasgos";
import { normalizarMecanicasRasgos } from "./rasgos/normalizarMecanicasRasgos";
import { normalizarCondicionesRasgos } from "./rasgos/estadoCondicionesRasgos";
import { calcularEstadisticasPersonaje } from "@/servicios/personajes/calculadorEstadisticasPersonaje";
import { EsquemaCamposConstructor } from "./rasgos/camposConstructor";
import { EsquemaDefinicionClaseJSON } from "@/tipos/esquemasCatalogos";
import {
  EsquemaHechizoBase,
  EsquemaObjetoInventario,
  type EfectoMecanicoRasgo,
  type PersonajeJugador
} from "@/tipos";
import catalogo from "@/datos/clases/bardo.json";
import HECHIZOS from "@/utiles/compendios/all.json";

interface RasgoCatalogoRaw {
  nombre: string;
  nivel: number;
  efectos?: EfectoMecanicoRasgo[];
}

interface SubclaseCatalogoRaw {
  nombre: string;
  rasgos?: RasgoCatalogoRaw[];
}

interface CatalogoBardoRaw {
  nombre: string;
  rasgos: RasgoCatalogoRaw[];
  subclases?: SubclaseCatalogoRaw[];
}

interface EfectoEsperado {
  origen: "clase" | "subclase";
  subclase?: string;
  rasgo: string;
  tipo: string;
  objetivo: string;
}

const catalogoTipado = catalogo as unknown as CatalogoBardoRaw;
const efectosCatalogo: EfectoEsperado[] = [];

for (const r of catalogoTipado.rasgos) {
  if (r.efectos && r.efectos.length > 0) {
    for (const ef of r.efectos) {
      efectosCatalogo.push({
        origen: "clase",
        rasgo: r.nombre,
        tipo: ef.tipo,
        objetivo: ef.objetivo
      });
    }
  }
}

for (const sub of catalogoTipado.subclases || []) {
  for (const r of sub.rasgos || []) {
    if (r.efectos && r.efectos.length > 0) {
      for (const ef of r.efectos) {
        efectosCatalogo.push({
          origen: "subclase",
          subclase: sub.nombre,
          rasgo: r.nombre,
          tipo: ef.tipo,
          objetivo: ef.objetivo
        });
      }
    }
  }
}

const hechizosParseados = HECHIZOS.map((h) => EsquemaHechizoBase.parse(h));
const hechizoPorNombre = (nombre: string) => hechizosParseados.find((h) => h.nombre === nombre)!;

const crearBardo = (nivel: number, subclase?: string, carisma = 18, destreza = 14): PersonajeJugador =>
  normalizarMecanicasRasgos(
    undefined,
    aplicarBuildClaseAPersonaje(
      {
        ...structuredClone(PERSONAJE_POR_DEFECTO),
        id: "verificacion-bardo",
        especie: "",
        caracteristicas: {
          fuerza: 10,
          destreza,
          constitucion: 12,
          inteligencia: 10,
          sabiduria: 12,
          carisma
        },
        gradosHabilidades: {
          ...PERSONAJE_POR_DEFECTO.gradosHabilidades,
          interpretacion: "competente",
          persuasion: "competente",
          historia: "competente",
          sigilo: "competente"
        }
      },
      "Bardo",
      nivel,
      subclase
    )
  );

describe("Verificación exhaustiva del Bardo y consumo de efectos en el Builder", () => {
  it("valida bardo.json contra EsquemaDefinicionClaseJSON y contabiliza exactamente 8 efectos directos", () => {
    const validado = EsquemaDefinicionClaseJSON.parse(catalogo);
    expect(validado.subclases).toHaveLength(4);
    // 1 base en Aprendiz de mucho (medio_bono_habilidades)
    // 2 base en Palabras de creación (conjuro_otorgado x2)
    // 2 en Danza: Juego de pies deslumbrante (modificador_ca, ataque_desarmado)
    // 3 en Valor: Entrenamiento marcial (competencia x3)
    expect(efectosCatalogo).toHaveLength(8);
  });

  const subclases = [
    "Colegio de la Danza",
    "Colegio del Glamour",
    "Colegio del Conocimiento",
    "Colegio del Valor"
  ];

  it.each(subclases)("construye y consume todos los rasgos y efectos para %s a nivel 20", (subNombre) => {
    const build = construirBuildClase("Bardo", 20, subNombre);
    expect(build).not.toBeNull();
    if (!build) return;

    expect(build.nivel).toBe(20);
    expect(build.clase.nombre).toBe("Bardo");
    expect(build.subclase?.nombre).toBe(subNombre);
    expect(build.dadoGolpe).toBe("d8");
    expect(build.configuracionMagica).toEqual({
      tipoLanzador: "completo",
      habilidadConjuro: "carisma",
      modeloConjuros: "preparados",
      nivelInicio: 1
    });

    // Las extensiones (Fuente de inspiración, Pericia nv 9, Inspiración en combate) deben fusionarse sin dejar tarjetas sueltas
    expect(build.rasgos.some((r) => r.categoriaMecanica === "extension")).toBe(false);
    const inspiracion = build.rasgos.find((r) => r.nombre === "Inspiración bárdica");
    expect(inspiracion?.descripcion).toContain("Fuente de inspiración (Nv. 5)");
    if (subNombre === "Colegio del Valor") {
      expect(inspiracion?.descripcion).toContain("Inspiración en combate (Nv. 3)");
    }

    const esperados = efectosCatalogo.filter((e) => e.origen === "clase" || e.subclase === subNombre);
    const todosEfectos = build.rasgos.flatMap((r) => r.efectos || []);

    for (const exp of esperados) {
      const existe = todosEfectos.some((ef) => ef.tipo === exp.tipo && ef.objetivo === exp.objetivo);
      expect(
        existe,
        `El efecto [${exp.tipo}] obj="${exp.objetivo}" del rasgo "${exp.rasgo}" debe estar presente en build.rasgos`
      ).toBe(true);
    }

    expect(build.efectosActivosResueltos).toBeDefined();
    expect(build.efectosActivosResueltos!.length).toBeGreaterThanOrEqual(esperados.length);

    const pj = crearBardo(20, subNombre);
    expect(pj.clase).toBe("Bardo");
    expect(pj.nivel).toBe(20);
    expect(pj.subclase).toBe(subNombre);

    const efectosPj = pj.rasgos.flatMap((r) => r.efectos || []);
    for (const exp of esperados) {
      const existeEnPj = efectosPj.some((ef) => ef.tipo === exp.tipo && ef.objetivo === exp.objetivo);
      expect(existeEnPj, `El efecto [${exp.tipo}] obj="${exp.objetivo}" debe estar en pj.rasgos`).toBe(true);
    }
  });

  describe("Consumo de efectos mecánicos y capacidades declarativas por los evaluadores del motor", () => {
    it("consume medio_bono_habilidades (Aprendiz de mucho) desde nivel 2 sin acumularse con pericia", () => {
      const pjNv1 = crearBardo(1);
      expect(tieneMedioBonoHabilidades(pjNv1)).toBe(false);
      expect(calcularEstadisticasPersonaje(pjNv1).habilidades.arcanos).toBe(0);

      const pjNv2 = crearBardo(2);
      expect(tieneMedioBonoHabilidades(pjNv2)).toBe(true);
      const statsNv2 = calcularEstadisticasPersonaje(pjNv2);
      expect(statsNv2.gradosHabilidadesEfectivos.arcanos).toBe("medio");
      expect(statsNv2.habilidades.arcanos).toBe(1); // floor(2 / 2)

      const pjNv17 = crearBardo(17);
      const statsNv17 = calcularEstadisticasPersonaje(pjNv17);
      expect(statsNv17.habilidades.arcanos).toBe(3); // floor(6 / 2)
      expect(statsNv17.habilidades.interpretacion).toBe(10); // +4 CAR + 6 BC (competente)
    });

    it("consume competencia dinámica de selectores (Pericia nv 2/9 y Competencias adicionales de Conocimiento)", () => {
      expect(crearBardo(1).rasgos.find((r) => r.nombre === "Pericia")).toBeUndefined();

      const pjNv9 = crearBardo(9, "Colegio del Conocimiento");
      const pericia = pjNv9.rasgos.find((r) => r.nombre === "Pericia")!;
      const compAd = pjNv9.rasgos.find((r) => r.nombre === "Competencias adicionales")!;
      expect(pericia.selectores).toHaveLength(2);

      const conSelecciones: PersonajeJugador = {
        ...pjNv9,
        rasgos: pjNv9.rasgos.map((r) => {
          if (r.id === pericia.id) {
            return {
              ...r,
              selectores: r.selectores?.map((s, idx) => ({
                ...s,
                valorActual: idx === 0 ? ["interpretacion", "persuasion"] : ["historia", "sigilo"]
              }))
            };
          }
          if (r.id === compAd.id) {
            return {
              ...r,
              selectores: r.selectores?.map((s) => ({ ...s, valorActual: ["arcanos", "medicina", "naturaleza"] }))
            };
          }
          return r;
        })
      };

      const extras = obtenerCompetenciasExtraRasgos(conSelecciones);
      expect(extras.pericias).toEqual(expect.arrayContaining(["interpretacion", "persuasion", "historia", "sigilo"]));
      expect(extras.habilidades).toEqual(expect.arrayContaining(["arcanos", "medicina", "naturaleza"]));

      const stats = calcularEstadisticasPersonaje(conSelecciones);
      expect(stats.gradosHabilidadesEfectivos.interpretacion).toBe("pericia");
      expect(stats.gradosHabilidadesEfectivos.historia).toBe("pericia");
      expect(stats.gradosHabilidadesEfectivos.arcanos).toBe("competente");
      // Nv 9: BC +4 -> pericia +8, CAR +4 => +12 en Interpretación
      expect(stats.habilidades.interpretacion).toBe(12);
    });

    it("consume modificador_ca y ataque_desarmado en Colegio de la Danza (Juego de pies deslumbrante)", () => {
      const pjNv2 = crearBardo(2, "Colegio de la Danza");
      expect(calcularDefensaSinArmaduraRasgos(pjNv2, calcularEstadisticasPersonaje(pjNv2).modificadores)).toBeNull();
      expect(evaluarAtaqueDesarmadoEspecial(pjNv2).aplica).toBe(false);

      const pjNv10 = crearBardo(10, "Colegio de la Danza", 18, 16); // DES +3, CAR +4
      const stats = calcularEstadisticasPersonaje(pjNv10);
      const defensa = calcularDefensaSinArmaduraRasgos(pjNv10, stats.modificadores);
      expect(defensa).toMatchObject({ aplica: true, caracteristicaExtra: "carisma", bonoExtra: 4 });
      expect(stats.claseArmadura.total).toBe(17); // 10 + 3 DES + 4 CAR

      const desarmado = evaluarAtaqueDesarmadoEspecial(pjNv10);
      expect(desarmado).toMatchObject({
        aplica: true,
        caracteristicaSugerida: "destreza",
        dadoDanoBase: "1d10"
      });

      const ataque = calcularAtaqueDesarmado({
        personajeActivo: pjNv10,
        statsCalculadas: stats,
        caracteristicasArmas: {},
        gruposArmasConsolidados: pjNv10.competenciasArmasGrupos,
        furiaEstaActiva: false,
        yaIncluyeFuriaEnEfectos: false
      });
      expect(ataque.caracteristicaUsada).toBe("destreza");
      expect(ataque.dadoDano).toBe("1d10+3");

      // Con escudo o armadura equipada, ambos efectos dejan de aplicarse
      const conEscudo: PersonajeJugador = {
        ...pjNv10,
        inventario: [
          EsquemaObjetoInventario.parse({
            idInstancia: "esc-1",
            idObjeto: "escudo",
            nombre: "Escudo",
            categoria: "escudos",
            subcategoria: "Escudo",
            equipado: true,
            cantidad: 1,
            pesoLb: 6
          })
        ]
      };
      expect(calcularDefensaSinArmaduraRasgos(conEscudo, stats.modificadores)).toBeNull();
      expect(evaluarAtaqueDesarmadoEspecial(conEscudo).aplica).toBe(false);
    });

    it("consume competencia estática de Entrenamiento marcial en Colegio del Valor desde nivel 3", () => {
      const pjNv2 = crearBardo(2, "Colegio del Valor");
      expect(obtenerCompetenciasExtraRasgos(pjNv2).armasGrupos).toEqual([]);
      expect(obtenerCompetenciasExtraRasgos(pjNv2).armadurasGrupos).toEqual([]);

      const pjNv3 = crearBardo(3, "Colegio del Valor");
      const extras = obtenerCompetenciasExtraRasgos(pjNv3);
      expect(extras.armasGrupos).toContain("marciales");
      expect(extras.armadurasGrupos).toEqual(expect.arrayContaining(["medias", "escudos"]));
    });

    it("consume conjuro_otorgado (Palabras de creación nv 20, Descubrimientos mágicos nv 6 y progresionConjuros de Glamour)", () => {
      const pjNv19 = crearBardo(19);
      expect(obtenerConjurosOtorgadosPorRasgos(pjNv19)).toEqual([]);

      const pjNv20 = crearBardo(20);
      expect(evaluarEfectosRasgosActivos(pjNv20).filter((e) => e.tipo === "conjuro_otorgado")).toHaveLength(2);
      expect(obtenerConjurosOtorgadosPorRasgos(pjNv20)).toEqual(
        expect.arrayContaining(["Palabra de poder: sanar", "Palabra de poder: matar"])
      );
      expect(pjNv20.conjurosSiemprePreparadosIds).toEqual(
        expect.arrayContaining(["Palabra de poder: sanar", "Palabra de poder: matar"])
      );

      // Colegio del Glamour: nivel 2 sin conjuros de subclase, nivel 3 con Hechizar/Imagen, nivel 6 añade Orden imperiosa
      expect(crearBardo(2, "Colegio del Glamour").conjurosSiemprePreparadosIds).toEqual([]);
      const glamour3 = crearBardo(3, "Colegio del Glamour");
      expect(glamour3.conjurosSiemprePreparadosIds).toEqual(
        expect.arrayContaining(["Hechizar persona", "Imagen múltiple"])
      );
      expect(glamour3.conjurosSiemprePreparadosIds).not.toContain("Orden imperiosa");
      const glamour6 = crearBardo(6, "Colegio del Glamour");
      expect(glamour6.conjurosSiemprePreparadosIds).toContain("Orden imperiosa");
      expect(tieneConjuroGratuitoActivo(glamour6, "Hechizar persona")).toBe(false);

      // Descubrimientos mágicos (Conocimiento nv 6)
      const conNv6 = crearBardo(6, "Colegio del Conocimiento");
      const desc = conNv6.rasgos.find((r) => r.nombre === "Descubrimientos mágicos")!;
      const idBola = hechizoPorNombre("Bola de fuego").id;
      const conBola: PersonajeJugador = {
        ...conNv6,
        rasgos: conNv6.rasgos.map((r) =>
          r.id === desc.id
            ? { ...r, selectores: r.selectores?.map((s) => ({ ...s, valorActual: [idBola] })) }
            : r
        )
      };
      expect(obtenerConjurosOtorgadosPorRasgos(conBola)).toContain(idBola);
    });

    it("consume ampliacionListaConjuros (Secretos mágicos nv 10), salvacionObjetivo y mecánicas de constructor", () => {
      const bola = hechizoPorNombre("Bola de fuego");
      const trucoClerigo = hechizosParseados.find((h) => h.nivel === 0 && h.clases?.includes("Clérigo") && !h.clases?.includes("Bardo"))!;
      expect(conjuroEnAmpliacion(crearBardo(9), bola, "Bardo")).toBe(false);
      expect(conjuroEnAmpliacion(crearBardo(10), bola, "Bardo")).toBe(true);
      expect(conjuroEnAmpliacion(crearBardo(10), trucoClerigo, "Bardo")).toBe(false);

      // Inspiración superior (nv 17 vs nv 18)
      const nv17 = crearBardo(17);
      const insp17 = nv17.rasgos.find((r) => r.nombre === "Inspiración bárdica")!;
      insp17.usosRestantes = 0;
      expect(restaurarUsosIniciativa(nv17).rasgos.find((r) => r.id === insp17.id)?.usosRestantes).toBe(0);

      const nv18 = crearBardo(18);
      const insp18 = nv18.rasgos.find((r) => r.nombre === "Inspiración bárdica")!;
      insp18.usosRestantes = 0;
      expect(restaurarUsosIniciativa(nv18).rasgos.find((r) => r.id === insp18.id)?.usosRestantes).toBe(2);

      // Juego de pies en tándem (Danza nv 6)
      const danza18 = crearBardo(18, "Colegio de la Danza");
      const inspDanza = danza18.rasgos.find((r) => r.nombre === "Inspiración bárdica")!;
      inspDanza.usosRestantes = 0;
      const tandem = danza18.rasgos.find((r) => r.nombre === "Juego de pies en tándem")!;
      expect(resolverIniciativaOpcional(danza18, tandem.id, false)).toBeUndefined();
      const conOrdenAntes = resolverIniciativaOpcional(danza18, tandem.id, true);
      expect(conOrdenAntes?.rasgos.find((r) => r.id === inspDanza.id)?.usosRestantes).toBe(1);

      // Glamour: salvacionObjetivo y desactivación por Incapacitado
      const glamour14 = crearBardo(14, "Colegio del Glamour");
      const magia = glamour14.rasgos.find((r) => r.nombre === "Magia cautivadora")!;
      const majestad = glamour14.rasgos.find((r) => r.nombre === "Majestad inquebrantable")!;
      expect(magia.salvacionObjetivo).toEqual({ caracteristica: "sabiduria", aptitud: "carisma" });
      expect(majestad.salvacionObjetivo).toEqual({ caracteristica: "carisma", aptitud: "carisma" });
      const majestadActiva: PersonajeJugador = {
        ...glamour14,
        condicionesActivas: ["Incapacitado"],
        rasgos: glamour14.rasgos.map((r) => (r.id === majestad.id ? { ...r, activo: true } : r))
      };
      expect(normalizarCondicionesRasgos(majestadActiva).rasgos.find((r) => r.id === majestad.id)?.activo).toBe(false);

      // Habilidad inigualable (Conocimiento nv 14): gastoSegunResultado
      const con14 = crearBardo(14, "Colegio del Conocimiento");
      const habilidad = con14.rasgos.find((r) => r.nombre === "Habilidad inigualable")!;
      const reservado = operarRecursoRasgo(con14, { tipo: "reservarIntento", id: "i1", idRasgo: habilidad.id, formula: "1d10" })!;
      const anotado = operarRecursoRasgo(reservado, { tipo: "anotarIntento", id: "i1", resultado: 5 })!;
      const fallido = operarRecursoRasgo(anotado, { tipo: "resolverIntento", id: "i1", exitoso: false })!;
      expect(fallido.rasgos.find((r) => r.nombre === "Inspiración bárdica")?.usosRestantes).toBe(4);
    });
  });

  describe("Escalados y niveles límite del Bardo", () => {
    it.each([
      [1, "1d6", "descanso_largo", undefined],
      [4, "1d6", "descanso_largo", undefined],
      [5, "1d8", "descanso_corto", 1],
      [9, "1d8", "descanso_corto", 1],
      [10, "1d10", "descanso_corto", 1],
      [14, "1d10", "descanso_corto", 1],
      [15, "1d12", "descanso_corto", 1],
      [20, "1d12", "descanso_corto", 1]
    ] as const)("Inspiración bárdica a nivel %i: dado=%s, recarga=%s, recuperarConEspacio=%s", (nivel, dado, recarga, recuperar) => {
      const insp = crearBardo(nivel).rasgos.find((r) => r.nombre === "Inspiración bárdica")!;
      expect(insp.formulaDados).toBe(dado);
      expect(insp.recuperacion).toBe(recarga);
      expect(insp.recuperarUsosConEspacio).toBe(recuperar);
      expect(insp.usosMaximos).toBe(4);
    });

    it("Manto de majestad recarga solo con espacio de nivel 3+ desde nivel 6", () => {
      expect(crearBardo(5, "Colegio del Glamour").rasgos.some((r) => r.nombre === "Manto de majestad")).toBe(false);
      const glamour6 = crearBardo(6, "Colegio del Glamour");
      const manto = glamour6.rasgos.find((r) => r.nombre === "Manto de majestad")!;
      manto.usosRestantes = 0;
      expect(operarRecursoRasgo(glamour6, { tipo: "recuperarUsosConEspacio", idRasgo: manto.id, nivel: 2 })).toBeUndefined();
      const recargado = operarRecursoRasgo(glamour6, { tipo: "recuperarUsosConEspacio", idRasgo: manto.id, nivel: 3 });
      expect(recargado?.rasgos.find((r) => r.id === manto.id)?.usosRestantes).toBe(1);
    });

    it("habilita Mejora de característica en 4/8/12/16 y Don épico en 19 sin adelantar rasgos de subclase", () => {
      const nv3 = crearBardo(3);
      expect(nv3.rasgos.filter((r) => r.nombre === "Mejora de característica")).toHaveLength(0);
      const nv16 = crearBardo(16);
      expect(nv16.rasgos.filter((r) => r.nombre === "Mejora de característica")).toHaveLength(4);
      expect(nv16.rasgos.some((r) => r.nombre === "Don épico")).toBe(false);
      const nv19 = crearBardo(19);
      expect(nv19.rasgos.filter((r) => r.nombre === "Don épico")).toHaveLength(1);
      expect(crearBardo(5, "Colegio de la Danza").rasgos.some((r) => r.nombre === "Movimiento inspirador")).toBe(false);
      expect(crearBardo(6, "Colegio de la Danza").rasgos.some((r) => r.nombre === "Movimiento inspirador")).toBe(true);
    });
  });
});

/** Mecánicas que el builder actual no puede modelar; se resuelven en mesa. */
const RESOLUCION_EN_MESA: ReadonlyArray<{ rasgo: string; subclase?: string; mecanica: string; motivo: string }> = [
  {
    rasgo: "Inspiración bárdica",
    mecanica: "Entregar el dado de Inspiración a otra criatura a 60 pies para que lo sume al fallar una prueba con d20",
    motivo: "El recurso, su escalado y la recarga están modelados; no existe transferencia de dados ni disparo condicional en fichas de terceros."
  },
  {
    rasgo: "Contraencantamiento",
    mecanica: "Reacción cuando tú o un aliado a 30 pies fallan una salvación contra Hechizado o Asustado para repetirla con ventaja",
    motivo: "No existe disparador reactivo al fallo de una salvación propia o ajena para repetirla con ventaja."
  },
  {
    rasgo: "Palabras de creación",
    mecanica: "Elegir una segunda criatura objetivo a 10 pies o menos del primer objetivo al lanzar Palabra de poder: sanar o Palabra de poder: matar",
    motivo: "La preparación permanente está modelada; no existe modificador declarativo que duplique el objetivo de conjuros específicos."
  },
  {
    rasgo: "Juego de pies deslumbrante",
    subclase: "Colegio de la Danza",
    mecanica: "Virtuoso de la danza (ventaja en Interpretación al bailar) y Golpes ágiles (ataque sin armas al gastar Inspiración bárdica)",
    motivo: "Defensa sin armadura y Daño bárdico están modelados; la ventaja condicional a bailar y el ataque gratuito al gastar un recurso se resuelven en mesa."
  },
  {
    rasgo: "Movimiento inspirador",
    subclase: "Colegio de la Danza",
    mecanica: "Moverse hasta la mitad de la velocidad como reacción (y permitir lo mismo a un aliado) sin provocar ataques de oportunidad",
    motivo: "El gasto de Inspiración bárdica como reacción está modelado; el movimiento fuera de turno y sobre un aliado se resuelve en mesa."
  },
  {
    rasgo: "Juego de pies en tándem",
    subclase: "Colegio de la Danza",
    mecanica: "Sumar el dado de Inspiración tirado en iniciativa también a los aliados a 30 pies",
    motivo: "La tirada opcional en iniciativa y su gasto están modelados; el bonificador a la iniciativa de aliados se aplica en mesa."
  },
  {
    rasgo: "Evasión líder",
    subclase: "Colegio de la Danza",
    mecanica: "No recibir daño al superar salvación de Destreza (o mitad al fallar) y compartirlo a 5 pies mientras no esté Incapacitado",
    motivo: "No existe tipo de efecto para modificar el daño resuelto tras una tirada de salvación ni para proyectarlo a aliados cercanos."
  },
  {
    rasgo: "Magia cautivadora",
    subclase: "Colegio del Glamour",
    mecanica: "Aplicar el estado de Hechizado o Asustado durante 1 minuto al fallar la salvación de Sabiduría tras lanzar Encantamiento o Ilusionismo",
    motivo: "El disparador tras lanzar, la recarga y la CD están modelados; aplicar estados y repetición de salvación sobre otra criatura se resuelve en mesa."
  },
  {
    rasgo: "Manto de inspiración",
    subclase: "Colegio del Glamour",
    mecanica: "Conceder 2× dado de PG temporales a aliados y permitirles moverse usando su reacción sin ataques de oportunidad",
    motivo: "El gasto, el dado heredado × 2 y la notificación están modelados; asignar PG temporales y movimiento en reacción a terceros se resuelve en mesa."
  },
  {
    rasgo: "Manto de majestad",
    subclase: "Colegio del Glamour",
    mecanica: "Hacer que criaturas Hechizadas por ti fallen automáticamente su salvación contra Orden imperiosa",
    motivo: "La preparación, el lanzamiento gratuito con activación y la recarga están modelados; imponer fallo automático en salvaciones ajenas se resuelve en mesa."
  },
  {
    rasgo: "Majestad inquebrantable",
    subclase: "Colegio del Glamour",
    mecanica: "Forzar al atacante a superar una salvación de Carisma en su primer impacto por turno o hacer que el ataque falle",
    motivo: "La activación, duración, condición y CD están modeladas; interceptar ataques enemigos en su turno se resuelve en mesa."
  },
  {
    rasgo: "Palabras cortantes",
    subclase: "Colegio del Conocimiento",
    mecanica: "Restar el dado de Inspiración bárdica de la tirada de daño, prueba o ataque de una criatura a 60 pies",
    motivo: "El gasto del padre y la tirada heredada están modelados; restar el resultado en la tirada de otra criatura se aplica en mesa."
  },
  {
    rasgo: "Inspiración en combate",
    subclase: "Colegio del Valor",
    mecanica: "Permitir a la criatura inspirada sumar el dado a su CA como reacción (Defensa) o al daño de su ataque (Ofensiva)",
    motivo: "La extensión textual se consolida en Inspiración bárdica; los efectos ejecutados por un aliado con el dado recibido se resuelven en mesa."
  },
  {
    rasgo: "Entrenamiento marcial",
    subclase: "Colegio del Valor",
    mecanica: "Usar un arma sencilla o marcial como canalizador mágico para conjuros de bardo",
    motivo: "Las competencias de armas, armaduras medias y escudos están modeladas; la equivalencia de canalizador mágico se aplica en mesa."
  },
  {
    rasgo: "Ataque adicional",
    subclase: "Colegio del Valor",
    mecanica: "Realizar dos ataques por acción de Atacar y sustituir uno de ellos por un truco de 1 acción",
    motivo: "No existe campo declarativo ni evaluador de número de ataques por acción ni sustitución de ataque por truco."
  },
  {
    rasgo: "Magia de batalla",
    subclase: "Colegio del Valor",
    mecanica: "Hacer un ataque con un arma como acción adicional tras lanzar un conjuro de 1 acción",
    motivo: "No existe disparador de economía de acciones que habilite un ataque de acción adicional tras lanzar un conjuro."
  }
];

/** Rasgos sin efecto mecánico calculable, con el motivo. */
const RASGOS_NARRATIVOS: ReadonlyArray<{ rasgo: string; subclase?: string; motivo: string }> = [
  { rasgo: "Subclase de bardo", motivo: "Marcador de nivel: la subclase se elige y se hidrata por separado." },
  { rasgo: "Rasgo de subclase", motivo: "Marcador de nivel: los rasgos reales viven en cada subclase." }
];

type RasgoCrudo = Record<string, unknown> & { nombre: string; efectos?: unknown[] };
const camposConstructor = new Set<string>([
  ...Object.keys(EsquemaCamposConstructor.shape),
  "selectores",
  "tablaProgresion",
  "formulaDados",
  "tieneUsosLimitados",
  "usosMaximos",
  "esActivable",
  "recuperacion",
  "ampliacionListaConjuros",
  "dispararAlTirarIniciativa",
  "restaurarUsosAlActivar",
  "recuperarUsosConEspacio",
  "gastarDePadre",
  "iniciativaOpcional",
  "gastoSegunResultado",
  "multiplicadorResultadoManual",
  "lanzamientoConActivacion",
  "trasLanzarConjuro",
  "conjurosOtorgados",
  "conjurosDesdeSelectores"
]);

function tieneMecanicaDeclarada(r: RasgoCrudo): boolean {
  if ((r.efectos ?? []).length > 0) return true;
  return Object.keys(r).some((k) => camposConstructor.has(k));
}

describe("Guardia de cobertura del Bardo: resolución en mesa y rasgos narrativos", () => {
  const crudos = catalogo as unknown as {
    rasgos: RasgoCrudo[];
    subclases: Array<{ nombre: string; rasgos: RasgoCrudo[] }>;
  };
  const todos = [
    ...crudos.rasgos.map((r) => ({ r, subclase: undefined as string | undefined })),
    ...crudos.subclases.flatMap((s) => s.rasgos.map((r) => ({ r, subclase: s.nombre })))
  ];
  const enLista = (lista: ReadonlyArray<{ rasgo: string; subclase?: string }>, rasgo: string, subclase?: string): boolean =>
    lista.some((e) => e.rasgo === rasgo && e.subclase === subclase);

  it("todo rasgo sin efectos ni campos del constructor está en RESOLUCION_EN_MESA o RASGOS_NARRATIVOS", () => {
    const huerfanos = todos
      .filter(({ r }) => !tieneMecanicaDeclarada(r))
      .filter(({ r, subclase }) => !enLista(RESOLUCION_EN_MESA, r.nombre, subclase) && !enLista(RASGOS_NARRATIVOS, r.nombre, subclase))
      .map(({ r, subclase }) => `${subclase ?? "base"}: ${r.nombre}`);
    expect(huerfanos).toEqual([]);
  });

  it("las listas solo referencian rasgos existentes y no se solapan", () => {
    for (const e of [...RESOLUCION_EN_MESA, ...RASGOS_NARRATIVOS]) {
      expect(todos.some(({ r, subclase }) => r.nombre === e.rasgo && subclase === e.subclase), `Rasgo inexistente: ${e.rasgo}`).toBe(true);
    }
    for (const n of RASGOS_NARRATIVOS) {
      expect(enLista(RESOLUCION_EN_MESA, n.rasgo, n.subclase), `Solapado: ${n.rasgo}`).toBe(false);
    }
    for (const e of [...RESOLUCION_EN_MESA, ...RASGOS_NARRATIVOS]) {
      expect(e.motivo.length).toBeGreaterThan(10);
    }
  });
});
