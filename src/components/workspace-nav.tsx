import Link from "next/link";
import {
  House, ClipboardList, UsersRound, Timer, Truck, Package, Layers, Shapes,
  Settings, Wallet, Receipt, ChartColumn, Calculator, ShieldCheck, Boxes, ChevronRight, Plus
} from "lucide-react";

type Destination = [string, string, typeof House, string];
export function WorkspaceNav({admin, path, close}: {
  admin: boolean; path?: string; close?: () => void;
}) {
  const groups: [string, Destination[]][] = [
    ["Mi día", [
      ["/dashboard","Inicio",House,"Agenda y resumen"],
      ["/pedidos","Pedidos",ClipboardList,"Cotizar, cobrar y entregar"],
      ["/tiempo","Tiempo",Timer,"Cronómetro e historial"],
      ["/clientes","Clientes",UsersRound,"Contactos y pedidos"],
      ["/envios","Envíos",Truck,"Despachos y retiros"],
    ]],
    ["Gestión", [
      ["/gastos",admin ? "Gastos" : "Mis gastos",Receipt,"Registrar compras y gastos"],
      ...admin ? [
        ["/ingresos-manuales","Ingresos manuales",Wallet,"Ingresos sin pedido"],
        ["/costeo","Costeo y rentabilidad",Calculator,"Ganancia por pedido"],
      ] as Destination[] : [],
      ["/reportes","Reportes",ChartColumn,"Consultar y descargar"],
    ]],
    ["Catálogos", [
      ["/productos","Productos",Package,"Piezas, precios y fotos"],
      ["/categorias","Categorías",Shapes,"Agrupar tus productos"],
      ["/materiales","Materiales",Layers,"Crear fichas de hilos y accesorios"],
      ["/inventario","Inventario",Boxes,admin ? "Ver cuánto queda, comprar o usar" : "Ver cuánto queda, usar o devolver"],
    ]],
  ];
  if (admin) groups.push(["Administración", [
    ["/configuracion","Configuración",Settings,"Negocio, adelanto y valor por hora"],
    ["/usuarios","Usuarios",ShieldCheck,"Personas y permisos"],
    ["/categorias-gastos","Categorías de gastos",Receipt,"Clasificar gastos"],
  ]]);
  const full = !path;
  return <nav aria-label={full ? "Todas las secciones" : "Navegación principal"} className={full ? "directory" : "side-links"}>
    {!full && <Link href="/pedidos/nuevo" onClick={close} className="button primary"><Plus size={18}/>Nuevo pedido</Link>}
    {groups.map(([section, links]) => <div key={section}>
      <h2 className="nav-caption">{section}</h2>
      {links.map(([href,title,Icon,description])=>{
        const active = path===href || path?.startsWith(href+"/");
        return <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={active ? "active" : undefined} onClick={close}>
          <Icon size={20} aria-hidden/><span>{title}{full && <small>{description}</small>}</span>
          {full && <ChevronRight size={17} aria-hidden/>}
        </Link>;
      })}
    </div>)}
  </nav>;
}
