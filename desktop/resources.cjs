'use strict';
const GiB=1024**3;
function recommend(total, free) {
  // Conservative initial estimates, not measured minimum requirements.
  if(total<8*GiB || free<3*GiB) return 'PP-FormulaNet-S';
  return 'PP-FormulaNet_plus-M';
}
function resources(total, free) {
  return {total:Math.round(total/GiB*10)/10,free:Math.round(free/GiB*10)/10,recommended:recommend(total,free)};
}
module.exports={recommend,resources};
