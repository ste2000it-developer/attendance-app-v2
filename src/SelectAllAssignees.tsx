type Props = {
  people: readonly {id:string; unavailable?:boolean}[];
  ids: string[];
  searching: boolean;
  disabled: boolean;
  onChange: (next:string[])=>void;
};

export default function SelectAllAssignees({people,ids,searching,disabled,onChange}:Props){
  const eligible = new Set(people.filter(p=>!p.unavailable).map(p=>p.id));
  const count = ids.filter(id=>eligible.has(id)).length;
  if(!eligible.size)return null;
  return <label className="select-all-assignees" style={{display:'flex',flexDirection:'row',alignItems:'center',gap:10,minHeight:44,cursor:'pointer',fontWeight:700}}>
    <input type="checkbox" style={{width:20,height:20,minHeight:0,margin:0,padding:0,appearance:'auto',accentColor:'#234fc0'}}
      disabled={disabled} checked={count===eligible.size}
      ref={input=>{if(input)input.indeterminate=count>0&&count<eligible.size;}}
      onChange={e=>onChange(e.currentTarget.checked
        ? Array.from(new Set([...ids,...eligible]))
        : ids.filter(id=>!eligible.has(id)))}/>
    {searching?'เลือกทุกคนที่ค้นพบ':'เลือกทุกคน'} ({eligible.size} คน)
  </label>;
}
