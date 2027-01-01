export function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className={small ? 'size-9' : 'size-14'} />
      <div className="text-left leading-none">
        <div className={`font-display font-bold tracking-wide ${small ? 'text-lg' : 'text-3xl'}`}>CAMPUS <span className="text-electric">ATTACK</span></div>
        <div lang="bn" className={`text-mute ${small ? 'mt-1 text-xs' : 'mt-2 text-base'}`}>ক্যাম্পাস অ্যাটাক</div>
      </div>
    </div>
  );
}
