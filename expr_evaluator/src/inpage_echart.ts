import { echart_theme, factory } from "./eval";
import { Expr } from "./exprs";

class EchartDataItem{
    name:string
    color?:string
    expr:Expr
    constructor(math:Element, attrElem:Element){
        this.name = attrElem.getAttribute("data-echart-data-name")!
        const color = attrElem.getAttribute("data-echart-data-color")?.trim()
        if(color && /^#?[a-zA-Z0-9]+$/.test(color)){
            this.color = color
        }
        const semantics = math.children[0]
        if(math.children.length === 1 && semantics.tagName === "semantics" &&
            semantics.children.length === 2 && semantics.children[1].tagName === "annotation"){
            math = semantics.children[0]
        }
        this.expr = factory.fromMathML(math)
        console.log("已解析图像元素公式：", this.expr.toString(), this.expr)
    }
}

class EchartGraph{
    graph_elem:HTMLElement
    items:EchartDataItem[] = []

    constructor(graph_elem:HTMLElement, maths:Element[]){
        this.graph_elem = graph_elem
        for(const math of maths){
            if(math.closest(".mathjaxcalc-echart") !== graph_elem)
                continue

            const attr_elem = math.closest("[data-echart-data-name]")
            if(!attr_elem || !graph_elem.contains(attr_elem))
                continue

            try{
                this.items.push(new EchartDataItem(math, attr_elem))
            }catch(e){
                console.error("以下图像元素公式没有被解析，因为", e, math)
            }
        }
    }

    calculate(){
        for(const {name, expr} of this.items){
            const result = expr.hasResult() ? expr.result() : undefined
            const value = result !== undefined && Number.isFinite(result) ? result : undefined
            console.log("图像元素公式求值：", name, value ?? "未知")
        }
    }
}

class RadarGraph extends EchartGraph{
    private chart_elem:HTMLDivElement
    private chart?:{setOption(option:object):void}

    constructor(graph_elem:HTMLElement, maths:Element[]){
        super(graph_elem, maths)
        this.chart_elem = document.createElement("div")
        this.chart_elem.className = "mathjaxcalc-echart-radar"
        this.chart_elem.style.height = "300px"
        if(this.items.length > 0)
            graph_elem.append(this.chart_elem)
    }

    override calculate(){
        const echarts = (window as any)["echarts"]
        if(!echarts || this.items.length === 0)
            return

        const groups = new Map<string, {color?:string; values:Map<string, number>}>()
        const axes = new Set<string>()
        const items = this.items.map(({name, color, expr})=>{
            const separator = name.indexOf("|")
            const seriesName = separator < 0 ? "" : name.slice(0, separator)
            const itemName = name.slice(separator + 1)
            const value = expr.result()
            axes.add(itemName)

            let group = groups.get(seriesName)
            if(!group){
                group = {values: new Map()}
                groups.set(seriesName, group)
            }
            group.color ??= color
            group.values.set(itemName, value)
            return {name: itemName, color, value}
        })

        const axisNames = Array.from(axes)
        const grouped = groups.size > 1 || !groups.has("")
        const data = grouped ? Array.from(groups, ([name, {color, values}])=>({
            name,
            value: axisNames.map(axis=>values.get(axis) ?? NaN),
            itemStyle: color ? {color} : undefined
        })) : [{value: items.map(({value})=>value)}]
        const chart = this.chart ??= echarts.init(this.chart_elem, echart_theme)
        chart.setOption({
            legend: {show: grouped, type: "scroll", bottom: 0, data: Array.from(groups.keys()).filter(name=>name !== "")},
            radar: {
                indicator: grouped ? axisNames.map(name=>({name, min: 0, max: 10})) :
                    items.map(({name, color})=>({name, color, min: 0, max: 10})),
                axisTick: {show: false},
                axisLabel: {show: false}
            },
            series: [{type: "radar", data}]
        })
    }
}

class PieGraph extends EchartGraph{
    private chart_elem:HTMLDivElement
    private chart?:{setOption(option:object):void}
    private readonly isRose:boolean

    constructor(graph_elem:HTMLElement, maths:Element[]){
        super(graph_elem, maths)
        this.isRose = graph_elem.getAttribute("data-type") === "rose"
        this.chart_elem = document.createElement("div")
        this.chart_elem.className = "mathjaxcalc-echart-pie"
        this.chart_elem.style.height = "300px"
        if(this.items.length > 0)
            graph_elem.append(this.chart_elem)
    }

    override calculate(){
        const echarts = (window as any)["echarts"]
        if(!echarts || this.items.length === 0)
            return

        const data = this.items.map(({name, color, expr})=>({
            name,
            value: expr.result(),
            itemStyle: color ? {color} : undefined
        })).filter(({value})=>Number.isFinite(value) && value > 0)

        const chart = this.chart ??= echarts.init(this.chart_elem, echart_theme)
        chart.setOption({
            tooltip: {trigger: "item", renderMode: "richText"},
            legend: {type: "scroll", bottom: 0},
            series: [{
                type: "pie",
                radius: this.isRose ? ["15%", "75%"] : "50%",
                roseType: this.isRose ? "area" : undefined,
                itemStyle: this.isRose ? {borderRadius: 8} : undefined,
                stillShowZeroSum: false,
                data
            }]
        })
    }
}

interface SunburstNode{
    id:string
    name:string
    value?:number
    children:SunburstNode[]
    itemStyle?:{color:string}
}

type HierarchyType = "sunburst"|"treemap"

function filterSunburstNodes(nodes:SunburstNode[]):SunburstNode[]{
    return nodes.filter(node=>{
        if(node.value === 0)
            return false
        node.children = filterSunburstNodes(node.children)
        return node.value !== undefined || node.children.length > 0
    })
}

function normalizeSunburstWeights(nodes:SunburstNode[], parentValue?:number){
    const total = nodes.reduce((sum, node)=>sum + (node.value ?? 1), 0)
    for(const node of nodes){
        const weight = node.value ?? 1
        node.value = parentValue === undefined ? weight : parentValue * (weight / total)
        normalizeSunburstWeights(node.children, node.value)
    }
}

class SunburstGraph extends EchartGraph{
    private chart_elem:HTMLDivElement
    private chart?:{setOption(option:object):void}

    constructor(graph_elem:HTMLElement, maths:Element[]){
        super(graph_elem, maths)
        this.chart_elem = document.createElement("div")
        this.chart_elem.className = "mathjaxcalc-echart-sunburst"
        this.chart_elem.style.height = "400px"
        if(this.items.length > 0)
            graph_elem.append(this.chart_elem)
    }

    override calculate(){
        if(this.graph_elem.getAttribute("data-type") === "treemap"){
            this.calculate_treemap()
            return
        }

        this.calculateHierarchy("sunburst")
    }

    calculate_treemap(){
        this.calculateHierarchy("treemap")
    }

    protected calculateHierarchy(type:HierarchyType):SunburstNode[]|undefined{
        const echarts = (window as any)["echarts"]
        if(!echarts || this.items.length === 0)
            return

        const roots:SunburstNode[] = []
        const nodes = new Map<string, SunburstNode>()
        for(const {name, color, expr} of this.items){
            const segments = name.split("|").map(segment=>segment.trim())
            if(segments.some(segment=>segment === ""))
                continue

            const value = expr.result()
            const weight = Number.isFinite(value) && value > 0 ? value : 0

            let children = roots
            let path = ""
            let node:SunburstNode|undefined
            for(const segment of segments){
                path = path ? `${path}|${segment}` : segment
                node = nodes.get(path)
                if(!node){
                    node = {id: path, name: segment, children: []}
                    nodes.set(path, node)
                    children.push(node)
                }
                children = node.children
            }
            if(node){
                node.value = (node.value ?? 0) + weight
                if(weight > 0 && color)
                    node.itemStyle = {color}
            }
        }

        const data = filterSunburstNodes(roots)
        normalizeSunburstWeights(data)
        this.chart ??= echarts.init(this.chart_elem, echart_theme)
        this.renderHierarchy(type, data)
        return data
    }

    protected renderHierarchy(type:HierarchyType, data:SunburstNode[]){
        const layout = type === "treemap" ? {
            roam: false,
            nodeClick: false,
            breadcrumb: {show: false},
            upperLabel: {show: true},
            itemStyle: {borderWidth: 1, gapWidth: 1}
        } : {
            radius: ["15%", "90%"],
            stillShowZeroSum: false,
            itemStyle: {borderWidth: 2},
            label: {rotate: "tangential"},
            emphasis: {focus: "ancestor"}
        }
        this.chart?.setOption({
            series: [{
                id: "formula-hierarchy",
                type,
                data,
                sort: null,
                universalTransition: true,
                animationDurationUpdate: 1000,
                ...layout
            }]
        })
    }
}

class SunTreeGraph extends SunburstGraph{
    private currentType:HierarchyType = "sunburst"
    private data?:SunburstNode[]

    constructor(graph_elem:HTMLElement, maths:Element[]){
        super(graph_elem, maths)
        if(this.items.length === 0)
            return

        const timer = window.setInterval(()=>{
            if(!this.graph_elem.isConnected){
                window.clearInterval(timer)
                return
            }
            if(this.data){
                this.currentType = this.currentType === "sunburst" ? "treemap" : "sunburst"
                this.renderHierarchy(this.currentType, this.data)
            }
        }, 8000)
    }

    override calculate(){
        this.data = this.calculateHierarchy(this.currentType)
    }
}

const Graphs:Record<string, typeof EchartGraph|undefined> = {
    __proto__:null,
    "radar":RadarGraph,
    "pie":PieGraph,
    "rose":PieGraph,
    "sunburst":SunburstGraph,
    "treemap":SunburstGraph,
    "suntree":SunTreeGraph
}

export const inpage_graphs:EchartGraph[] = []

export function parse_inpage_echart(){
    for(const root of Array.from(document.getElementsByClassName("mathjaxcalc-echart"))){
        const maths = Array.from(root.getElementsByTagName("math"))
        if(maths.length === 0)
            continue
        const graph_type = root.getAttribute("data-type")
        console.log("监测到公式计算图像，类型为：" + graph_type)

        const Graph = Graphs[graph_type ?? ""] ?? EchartGraph
        inpage_graphs.push(new Graph(root as HTMLElement, maths))
    }
}
