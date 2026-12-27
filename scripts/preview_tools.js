// Preview only. All inputs come from the current Map page's scoped markers.
const toolsPanel = document.createElement('section');
toolsPanel.id = 'toolsPanel';
toolsPanel.hidden = true;
toolsPanel.setAttribute('aria-label','Map tools');
const insights = action('Insights',showInsights);
insights.id = 'insights';
byId('locationCounter').append(insights);
const tools = action('Map tools',()=>{
    toolsMenu.hidden = !toolsMenu.hidden;
    tools.setAttribute('aria-expanded',String(!toolsMenu.hidden));
});
const toolsMenu = document.createElement('div');
toolsMenu.hidden = true;
toolsMenu.append(action('Area',()=>startArea(selectedStoreId && findScopedStore(selectedStoreId))));
const launcher = document.createElement('div');
launcher.id = 'toolsLauncher';
launcher.append(tools,toolsMenu);
mapSurface.append(launcher,toolsPanel);
const analysisLayer = L.layerGroup().addTo(map);
let draft = null, tour = null;
function toolText(tag,text){
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}
function toolHeader(title){
    toolsMenu.hidden = true;
    tools.setAttribute('aria-expanded','false');
    setMobileFiltersOpen(false);
    closeLookup();
    hidePeek();
    const header = toolText('header',title);
    const close = action('×',()=>closeTools());
    close.setAttribute('aria-label','Close '+title);
    header.append(close);
    toolsPanel.replaceChildren(header);
    toolsPanel.hidden = false;
    mapSurface.classList.add('tools-open');
    close.focus({preventScroll:true});
}
function closeTools(restore=true){
    const previous = draft || density;
    if(density){
        grid.clearLayers();
        mapSurface.classList.remove('density-open');
        density = null;
    }
    if(previous && restore) map.setView(previous.view,previous.zoom,{animate:false});
    draft = null;
    toolsPanel.hidden = true;
    mapSurface.classList.remove('tools-open','radius-preview','choosing-center');
    drawArea(activeArea);
    if(restore && previous && !previous.selected) syncUrlState();
    if(restore && previous?.selected){
        setSelectedStore(previous.selected);
        if(isMobileFiltersLayout()) focusSearchTarget(findScopedStore(previous.selected));
    }
    if(restore) (previous ? tools : insights).focus({preventScroll:true});
}
function filterSummary(){
    const filters = getFilterSelections();
    return Object.keys(groups).filter(k=>filters[k].length)
        .map(k=>groups[k]+' · '+filters[k].join(', ')).join(' / ') || 'All locations';
}
function showInsights(){
    toolHeader('Insights');
    const items = currentFilteredMarkers, total = pageScopeMarkers.length;
    const cities = new Set(items.map(i=>i.store.City).filter(Boolean));
    const counts = new Map();
    for(const {store} of items) if(store.StoreType) counts.set(store.StoreType,(counts.get(store.StoreType)||0)+1);
    const ranked = [...counts].sort(([a,x],[b,y])=>y-x || a.localeCompare(b,'en'));
    const share = toolText('div','');
    share.append(toolText('b',(total ? items.length*100/total : 0).toFixed(1)+'%'), '  '+items.length+' of '+total+' locations');
    toolsPanel.append(toolText('div',filterSummary()+(activeArea ? ' / '+(activeArea.km ? activeArea.km+' km':'Map area') : '')),
        share,toolText('small','Share of '+(mapView.brand?.label || 'network')+' locations on this page'),
        toolText('strong',counts.size+' categories · '+cities.size+' cities'));
    if(!items.length) toolsPanel.append(toolText('p','No matching locations. Go back to adjust filters or clear the area.'));
    function addRows(entries){
        for(const [name,count] of entries){
            const row = action(name,()=>{
                closeTools();
                setSelectedStore(null);
                setSelections({...getFilterSelections(),categories:[name]});
                applyFilters();
            });
            row.className = 'category-rank';
            const bar = document.createElement('i');
            bar.style.width = (100*count/ranked[0][1])+'%';
            row.append(bar,toolText('strong',count));
            toolsPanel.append(row);
        }
    }
    addRows(ranked.slice(0,5));
    const back = action('Back to filters',()=>{
        closeTools();
        setSelectedStore(null);
        if(isMobileFiltersLayout()) setMobileFiltersOpen(true);
        else setDesktopPanelCollapsed(false);
    });
    if(ranked.length>5) toolsPanel.append(action('Show '+(ranked.length-5)+' more categories',event=>{
        event.currentTarget.remove();
        addRows(ranked.slice(5));
        toolsPanel.append(back);
        toolsPanel.querySelectorAll('.category-rank')[5].focus();
    }));
    toolsPanel.append(back);
}
function readRadius(){
    const raw = new URLSearchParams(location.search).get('radius');
    if(currentView==='gallery' || !raw || !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,[135],\d*$/.test(raw)) return null;
    const [lat,lng,km,id] = raw.split(',');
    if(Math.abs(lat)>90 || Math.abs(lng)>180) return null;
    const item = id && findScopedStore(id);
    const point = L.latLng(+lat,+lng);
    return {lat:+lat,lng:+lng,km:+km,id:item && item.marker.getLatLng().equals(point) ? id : ''};
}
function inRadius(item,area){
    return map.distance(item.marker.getLatLng(),area) <= area.km*1000;
}
function drawArea(area){
    analysisLayer.clearLayers();
    if(!area?.km) return;
    const ring = L.circle(area,{radius:area.km*1000,color:'#1555ed',weight:2,fillOpacity:.09,interactive:false}).addTo(analysisLayer);
    if(draft){
        for(const item of draft.items){
            L.circleMarker(item.marker.getLatLng(),{radius:6,weight:2,color:'white',fillOpacity:1,
                fillColor:inRadius(item,area)?'#1555ed':'#75859a',interactive:false}).addTo(analysisLayer);
        }
    }
    L.circleMarker(area,{radius:8,color:'#102546',fillColor:'white',fillOpacity:1,interactive:false}).addTo(analysisLayer);
    L.circleMarker(area,{radius:3,color:'#1555ed',interactive:false}).addTo(analysisLayer);
    return ring;
}
function refreshTools(){
    mapSurface.classList.toggle('radius-active',!!activeArea?.km);
    byId('searchAreaBtn').textContent = activeArea?.km ? 'Replace radius with this area' : 'Search this area';
    if(draft || tour) return;
    drawArea(activeArea);
    if(density) showDensity();
    else if(!toolsPanel.hidden) showInsights();
}
function addCenterButton(container,item){
    if(!toolsPanel.hidden && !draft) closeTools(false);
    if(selection || container.querySelector('.use-center')) return;
    const button = action('Set as center',()=>startArea(item));
    button.className = 'use-center';
    container.append(button);
}
function startArea(item){
    const area = activeArea?.km ? activeArea : null;
    draft = {view:map.getCenter(),zoom:map.getZoom(),selected:selectedStoreId,
        items:matching(getFilterSelections(),null),area};
    map.stop();
    map.closePopup();
    setSelectedStore(null);
    mapSurface.classList.add('radius-preview');
    if(item) setCenter(item.marker.getLatLng(),item.store.ID);
    else if(area) renderRadius(true);
    else chooseCenter();
}
function chooseCenter(){
    toolHeader('Area');
    mapSurface.classList.add('choosing-center');
    analysisLayer.clearLayers();
    const stores = document.createElement('select');
    stores.setAttribute('aria-label','Choose a location');
    stores.add(new Option('Choose a location…',''));
    for(const {store} of draft.items) stores.add(new Option('ID '+store.ID+' · '+store.StoreName,store.ID));
    stores.onchange = ()=>{
        const item = findScopedStore(stores.value);
        if(item) setCenter(item.marker.getLatLng(),stores.value);
    };
    toolsPanel.append(toolText('div','Tap the map or choose a location to set the center.'),stores,
        action('Use map center',()=>setCenter(map.getCenter())));
    if(activeArea) toolsPanel.append(action('Clear area',clearArea));
}
map.on('click',event=>{
    if(mapSurface.classList.contains('choosing-center')) setCenter(event.latlng);
});
function setCenter(point,id=''){
    const {lat,lng} = point.wrap();
    draft.area = {lat,lng,id,km:draft.area?.km || 3};
    renderRadius(true);
}
function clearArea(){
    closeTools(false);
    activeArea = null;
    areaPrompt = false;
    applyFilters();
}
function renderRadius(fitCircle){
    mapSurface.classList.remove('choosing-center');
    toolHeader('Area');
    const {area,items} = draft;
    const center = area.id && findScopedStore(area.id);
    const inside = items.filter(item=>inRadius(item,area)).sort((a,b)=>
        map.distance(area,a.marker.getLatLng())-map.distance(area,b.marker.getLatLng()));
    const applied = area === activeArea;
    toolsPanel.append(toolText('small',filterSummary()),toolText('strong',center ?
        'ID '+area.id+' · '+center.store.StoreName : area.lat.toFixed(5)+', '+area.lng.toFixed(5)),
        action('Set center on map',chooseCenter));
    const options = document.createElement('div');
    options.className = 'radius-options';
    for(const km of [1,3,5]){
        const count = items.filter(item=>inRadius(item,{...area,km})).length;
        const option = action(km+' km ('+count+')',()=>{
            if(area.km===km) return;
            draft.area = {...area,km};
            renderRadius(true);
            toolsPanel.querySelector('[aria-pressed=true]').focus();
        });
        option.setAttribute('aria-pressed',String(area.km===km));
        options.append(option);
    }
    const summary = toolText('strong',inside.length+' locations · '+new Set(inside.map(i=>i.store.StoreType).filter(Boolean)).size+' categories');
    summary.setAttribute('role','status');
    const key = toolText('small','Inside  ');
    key.className = 'radius-key';
    key.append(toolText('span','Outside'),' · Straight-line distance');
    toolsPanel.append(options,summary,key);
    if(!inside.length) toolsPanel.append(toolText('div','No locations. Try another center or a larger radius.'));
    if(activeArea && !activeArea.km) toolsPanel.append(toolText('small','Applying replaces the rectangular area.'));
    const primary = applied ? action('Add to shortlist',()=>{
        const size = saved.size;
        inside.forEach(item=>saved.add(item.store.ID));
        saveChanges();
        primary.textContent = (saved.size-size)+' added · '+saved.size+' saved';
        primary.disabled = true;
    }) : action('Apply area',()=>{
        activeArea = area;
        areaPrompt = false;
        draft = null;
        toolsPanel.hidden = true;
        applyFilters();
        startArea(null);
        draft.view = map.getCenter();
        draft.zoom = map.getZoom();
    });
    primary.disabled = applied && !inside.length;
    primary.className = 'tools-primary';
    const actions = document.createElement('div');
    actions.className = 'radius-options';
    actions.append(primary,action('Clear area',clearArea));
    toolsPanel.append(actions);
    const ring = drawArea(area);
    if(fitCircle){
        const mobile = isMobileFiltersLayout();
        map.fitBounds(ring.getBounds(),{animate:false,paddingTopLeft:[mobile?15:toolsPanel.offsetWidth+55,30],
            paddingBottomRight:[25,mobile?toolsPanel.offsetHeight+40:35]});
    }
}

// Spherical azimuthal equidistant projection in km, using Leaflet's Earth radius.
// Outside radius searches the origin stays fixed at the national map center.
function densityCells(items){
    const origin = activeArea?.km ? activeArea : {lat:51.1657,lng:10.4515};
    const rad = Math.PI/180, R = L.CRS.Earth.R/1000;
    const sin = Math.sin(origin.lat*rad), cos = Math.cos(origin.lat*rad);
    function point(x,y){
        const r = Math.hypot(x,y);
        if(!r) return L.latLng(origin.lat,origin.lng);
        const s = Math.sin(r/R), c = Math.cos(r/R);
        return L.latLng(Math.asin(c*sin+y*s*cos/r)/rad,
            origin.lng+Math.atan2(x*s,r*cos*c-y*sin*s)/rad);
    }
    const cells = new Map();
    for(const item of items){
        const ll = item.marker.getLatLng();
        const lat = ll.lat*rad, dl = (ll.lng-origin.lng)*rad;
        const east = Math.cos(lat)*Math.sin(dl);
        const north = cos*Math.sin(lat)-sin*Math.cos(lat)*Math.cos(dl);
        const bearing = Math.atan2(east,north), km = map.distance(origin,ll)/1000;
        const x = Math.round(km*Math.sin(bearing)), y = Math.round(km*Math.cos(bearing));
        const key = x+','+y;
        if(!cells.has(key)) cells.set(key,{
            center:point(x,y), central:!!activeArea?.km && !x && !y, items:[],
            corners:[point(x-.5,y-.5),point(x+.5,y-.5),point(x+.5,y+.5),point(x-.5,y+.5)]
        });
        cells.get(key).items.push(item);
    }
    return [...cells.values()].sort((a,b)=>Number(b.central)-Number(a.central)||b.items.length-a.items.length);
}
let density = null;
const grid = L.layerGroup().addTo(map);
map.createPane('densityPane').style.zIndex = 550;
toolsMenu.append(action('Density',()=>{
    map.stop();
    density = {view:map.getCenter(),zoom:map.getZoom(),selected:selectedStoreId};
    map.closePopup();
    mapSurface.classList.add('density-open');
    showDensity();
    if(activeArea?.km && density.cells.length) browseGrid();
}));
function browseGrid(){
    const {cells} = density;
    const mobile = isMobileFiltersLayout();
    const bounds = L.latLngBounds(cells.flatMap(cell=>cell.corners));
    const left = mobile ? 10 : toolsPanel.offsetWidth+50;
    const bottom = mobile ? toolsPanel.offsetHeight+30 : 30;
    const z = Math.min(14,map.getBoundsZoom(bounds,false,[left+20,bottom+20]));
    if(z<13 && !activeArea?.km){
        focusCell(cells[0]);
        return;
    }
    const zoom = Math.max(13,z);
    const center = map.project(bounds.getCenter(),zoom).add([(20-left)/2,(bottom-20)/2]);
    map.setView(map.unproject(center,zoom),zoom,{animate:false});
}
function focusCell(cell){
    const mobile = isMobileFiltersLayout(), z = Math.max(14,map.getZoom());
    const offset = mobile ? [0,(toolsPanel.offsetHeight+20)/2] : [-toolsPanel.offsetWidth/2,0];
    map.setView(map.unproject(map.project(cell.center,z).add(offset),z),z,{animate:false});
}
function inspectCell(cell){
    toolHeader(cell.central?'Center cell':'Density');
    toolsPanel.append(toolText('strong',cell.items.length+(cell.items.length===1?' location':' locations')+' · 1 km × 1 km'),
        action('Back to grid',()=>showDensity(cell)));
    for(const item of cell.items){
        toolsPanel.append(action('ID '+item.store.ID+' · '+item.store.StoreName,()=>{
            closeTools(false);
            selectStore(item);
        }));
    }
    focusCell(cell);
}
function showDensity(returnTo){
    toolHeader('Density');
    const cells = densityCells(currentFilteredMarkers);
    const total = currentFilteredMarkers.length;
    toolsPanel.append(toolText('small',filterSummary()+(activeArea ? activeArea.km ? ' / '+activeArea.km+' km':' / Map area':'')),
        toolText('strong',total+(total===1?' location':' locations')+' in '+cells.length+(cells.length===1?' occupied cell':' occupied cells')),
        toolText('small','1 km × 1 km · Darker blue means more locations.'),
        action(isClusterMode?'Back to clusters':'Back to pins',()=>closeTools()));
    if(activeArea) toolsPanel.append(action('Clear area',clearArea));
    const hint = action('Zoom in to see cells',browseGrid);
    toolsPanel.append(hint);
    if(!total) toolsPanel.append(toolText('p','No matching locations. Close Density to adjust filters.'));
    for(const cell of cells){
        const ids = cell.items.map(i=>i.store.ID).join(', ');
        const label = (cell.central?'Center cell':cell.items[0].store.City)+' · ID '+ids;
        const row = action(label,()=>inspectCell(cell));
        row.className = 'density-row';
        row.prepend(toolText('span',cell.items.length));
        toolsPanel.append(row);
        cell.label = label;
        if(returnTo && cell.center.equals(returnTo.center)) row.focus();
    }
    density.cells = cells;
    density.hint = hint;
    drawDensity();
}
function drawDensity(){
    grid.clearLayers();
    if(!density) return;
    const {cells,hint} = density;
    hint.hidden = !cells.length || map.getZoom()>=13;
    if(!hint.hidden) return;
    for(const cell of cells){
        const n = cell.items.length;
        const color = ['#aaceff','#2664d5','#103e99','#092664'][Math.min(n,4)-1];
        const open = ()=>inspectCell(cell);
        L.polygon(cell.corners,{weight:1,color:'#194bb2',fillColor:color,fillOpacity:.78,
            bubblingMouseEvents:false}).on('click',open).addTo(grid);
        const button = action(String(n),open);
        button.setAttribute('aria-label',cell.label);
        button.className = 'density-count';
        button.style.background = color;
        if(n===1) button.style.color = '#102546';
        L.DomEvent.disableClickPropagation(button);
        L.marker(cell.center,{pane:'densityPane',keyboard:false,interactive:false,
            icon:L.divIcon({html:button,className:'density-label',iconSize:[44,44]})}).addTo(grid);
    }
}
map.on('zoomend',drawDensity);

// Present a snapshot without changing the live markers, filters, URL or shortlist.
const present = action('Present',()=>{
    if(!saved.size) return;
    if(!toolsMenu.hidden) tools.click();
    dialog.close();
    tour = {items:[...saved].map(findScopedStore),view:map.getCenter(),zoom:map.getZoom()};
    document.body.classList.add('presenting');
    showSlide(-1);
    exitTour.focus();
});
present.id = 'present';
dialog.querySelector('header').insertBefore(present,closeList);
const slide = document.createElement('section');
slide.id = 'slide';
const caption = document.createElement('div');
caption.setAttribute('aria-live','polite');
const previous = action('Previous',()=>showSlide(tour.index-1));
const next = action('Next',()=>showSlide(tour.index+1));
const overview = action('Overview',()=>showSlide(-1));
const exitTour = action('Exit ×',()=>endTour());
exitTour.id = 'exitTour';
byId('viewBrand').after(exitTour);
slide.append(caption,previous,overview,next);
mapSurface.append(slide);
function showSlide(index){
    const {items} = tour;
    if(index < -1 || index>=items.length) return;
    tour.index = index;
    const item = items[index];
    previous.disabled = index<=0;
    next.disabled = index===items.length-1;
    overview.disabled = !item;
    caption.replaceChildren(toolText('strong',item ? item.store.StoreName : 'Shortlist overview'),
        toolText('div',item ? (index+1)+' / '+items.length+' · ID '+item.store.ID+' · '+item.store.StoreType+' · '+item.store.City :
            items.length+' location'+(items.length===1?'':'s')));
    analysisLayer.clearLayers();
    const visible = item ? [item] : items;
    for(const point of visible){
        L.circleMarker(point.marker.getLatLng(),{radius:9,color:'white',weight:3,fillColor:'#1555ed',fillOpacity:1,interactive:false})
            .bindTooltip(toolText('strong','ID '+point.store.ID),{permanent:true,direction:'top',offset:[0,-9]})
            .addTo(analysisLayer);
    }
    map.fitBounds(visible.map(i=>i.marker.getLatLng()),{animate:false,maxZoom:item?16:14,
        paddingTopLeft:[42,60],paddingBottomRight:[42,slide.offsetHeight+45]});
}
function endTour(restore=true){
    if(restore) map.setView(tour.view,tour.zoom,{animate:false,reset:true});
    tour = null;
    document.body.classList.remove('presenting');
    drawArea(activeArea);
    if(restore) openList.focus({preventScroll:true});
}
window.addEventListener('keydown',event=>{
    if(tour){
        if(event.key==='Escape') endTour();
        else if(event.key==='ArrowRight') next.click();
        else if(event.key==='ArrowLeft') previous.click();
        else return;
        event.preventDefault();
        event.stopPropagation();
    }else if(event.key==='Escape' && !dialog.open){
        if(!toolsPanel.hidden) closeTools();
        else if(!toolsMenu.hidden) tools.click();
    }
},true);
// Keep the circle on Map only. Browser history restores it from the Map URL.
let pausedRadius = null;
window.addEventListener('popstate',()=>{
    pausedRadius = null;
    if(tour) endTour(false);
    if(!toolsPanel.hidden) closeTools(false);
});
byId('galleryViewBtn').addEventListener('click',()=>{
    if(!toolsPanel.hidden) closeTools();
    if(!toolsMenu.hidden) tools.click();
    if(activeArea?.km){
        pausedRadius = activeArea;
        activeArea = null;
        urlStateReady = false;
        applyFilters();
        urlStateReady = true;
    }
});
byId('mapViewBtn').addEventListener('click',()=>{
    if(!pausedRadius) return;
    activeArea = pausedRadius;
    pausedRadius = null;
    urlStateReady = false;
    applyFilters();
    urlStateReady = true;
});
