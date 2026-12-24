// Every irreversible action is preceded by validation of the chosen entities.
export async function saveAndFinish({lesson,original,f,checkERP,rpc,alfaId,talkId,erpId,reloadAlfa,reloadTalk,progress,onReportsSaved}){
  let alphaSubmitted=false,talkSubmitted=false,reportsVerified=false,finishAttempted=false;
  try{
    await checkERP();
    const a=await rpc(alfaId,'alphaRead'),t=await rpc(talkId,'talkOpen',f.url);
    if(a.topic!==f.topic||a.video!==f.url||t.title!==f.title||(original.id&&a.id!==original.id)||a.day!==lesson.day||a.time!==lesson.time)throw Error('Черновик изменился. Проверьте обе формы.');
    progress('Сохраняю тему и ссылку в АльфаCRM…');
    alphaSubmitted=true;
    await rpc(alfaId,'alphaSave',{lesson,expected:original,topic:f.topic,video:f.url});
    await reloadAlfa();
    const verify=await rpc(alfaId,'alphaOpen',lesson);
    if((original.id&&verify.id!==original.id)||verify.topic!==f.topic||verify.video!==f.url||verify.day!==lesson.day||verify.time!==lesson.time)throw Error('Не удалось подтвердить сохранение АльфаCRM.');
    progress('АльфаCRM подтверждена. Сохраняю название записи Толка…');
    talkSubmitted=true;
    await rpc(talkId,'talkSave',{url:f.url,title:f.title});
    await reloadTalk();
    const check=await rpc(talkId,'talkOpen',f.url);
    if(check.title!==f.title||check.url!==f.url)throw Error('Толк не подтвердил новое название.');
    reportsVerified=true;
    onReportsSaved();
    await checkERP();
    progress('Оба отчёта сохранены и проверены. Завершаю выбранный урок ERP…');
    finishAttempted=true;
    const result=await rpc(erpId,'erpFinish',lesson);
    if(!result?.completed){
      return {complete:false,message:result?.manualConfirmation?'Оба отчёта сохранены. В ERP открылось подтверждение: проверьте его вручную.':'Оба отчёта сохранены. Результат завершения ERP не подтверждён: проверьте урок вручную, не повторяйте действие вслепую.'};
    }
    return {complete:true,message:'Готово: оба отчёта сохранены и проверены, урок ERP завершён.'};
  }catch(e){
    return {complete:false,message:(reportsVerified?'Оба отчёта сохранены и проверены. ':((alphaSubmitted?'АльфаCRM: попытка сохранения. ':'')+(talkSubmitted?'Толк: попытка сохранения. ':'')))+(finishAttempted?'Завершение ERP не подтверждено. ':'Урок ERP не был завершён расширением. ')+e.message+' Проверьте вручную; автоматических повторов нет.'};
  }
}
