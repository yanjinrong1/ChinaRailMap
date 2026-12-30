// Visual train grouping only; never changes the category used by the rail router.
export const ROUTE_COLORS={highspeed:'#d92535',conventional:'#3d8b40',intercity:'#1678d4'};
export const DARK_ROUTE_COLORS={highspeed:'#ff5a63',conventional:'#69b85d',intercity:'#58acff'};
export const ROUTE_CLASS_ORDER=['highspeed','conventional','intercity'];
export function trainRouteClass(train){
 // K and T numbers changed meaning on December 28. Prefer the snapshot's classification.
 if(train.category==='high-speed-emu'||train.category==='emu')return 'highspeed';
 if(train.category==='intercity-emu'||train.category==='suburban')return 'intercity';
 if(train.category==='conventional')return 'conventional';
 const code=String(train.code||train.id||'').trim().toUpperCase();
 if(/^[GD]/.test(code))return 'highspeed';
 if(/^[CS]/.test(code))return 'intercity';
 return 'conventional';
}
