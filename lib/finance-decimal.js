export const MAX_MONEY_CENTS=1e12;

// Parse decimal text without multiplying binary fractions. The digits of all
// accepted cent values fit exactly in Number, including both monetary limits.
export function decimalCents(text){
 const match=/^([+-]?)([0-9]+)(?:\.([0-9]{1,2}))?$/.exec(text);
 if(!match)throw Error('Valor inválido. Use até duas casas decimais.');
 const cents=Number(match[2]+(match[3]??'').padEnd(2,'0'));
 if(!Number.isSafeInteger(cents)||cents>MAX_MONEY_CENTS)throw Error('Valor fora do limite.');
 return match[1]==='-'?-cents:cents;
}
