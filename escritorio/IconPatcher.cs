// Reemplaza el ícono de un .exe por el de un archivo .ico (solo se usa al construir la app).
// Uso: IconPatcher.exe <archivo.exe> <icono.ico>
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

static class IconPatcher
{
    const int RT_ICON = 3, RT_GROUP_ICON = 14;
    const uint LOAD_LIBRARY_AS_DATAFILE = 0x2;

    delegate bool EnumNameProc(IntPtr h, IntPtr type, IntPtr name, IntPtr lp);
    delegate bool EnumLangProc(IntPtr h, IntPtr type, IntPtr name, ushort lang, IntPtr lp);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint cb);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool EndUpdateResource(IntPtr h, bool discard);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr LoadLibraryEx(string file, IntPtr h, uint flags);
    [DllImport("kernel32.dll")]
    static extern bool FreeLibrary(IntPtr h);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool EnumResourceNames(IntPtr h, IntPtr type, EnumNameProc cb, IntPtr lp);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool EnumResourceLanguages(IntPtr h, IntPtr type, IntPtr name, EnumLangProc cb, IntPtr lp);

    class Res { public IntPtr Name; public string StrName; public ushort Lang; }

    static int Main(string[] args)
    {
        if (args.Length < 2) { Console.WriteLine("uso: IconPatcher <exe> <ico>"); return 2; }
        string exe = args[0];
        byte[] ico = File.ReadAllBytes(args[1]);
        int count = BitConverter.ToUInt16(ico, 4);

        // 1) localizar los grupos de íconos existentes (nombre + idioma)
        List<Res> groups = new List<Res>();
        IntPtr lib = LoadLibraryEx(exe, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE);
        if (lib == IntPtr.Zero) { Console.WriteLine("no se pudo abrir " + exe); return 1; }
        List<IntPtr> names = new List<IntPtr>();
        List<string> strNames = new List<string>();
        EnumResourceNames(lib, (IntPtr)RT_GROUP_ICON, delegate(IntPtr h, IntPtr t, IntPtr n, IntPtr lp)
        {
            if (((long)n >> 16) == 0) { names.Add(n); strNames.Add(null); }
            else { names.Add(n); strNames.Add(Marshal.PtrToStringUni(n)); }
            return true;
        }, IntPtr.Zero);
        for (int i = 0; i < names.Count; i++)
        {
            IntPtr n = names[i];
            string sn = strNames[i];
            EnumResourceLanguages(lib, (IntPtr)RT_GROUP_ICON, n, delegate(IntPtr h, IntPtr t, IntPtr nn, ushort lang, IntPtr lp)
            {
                Res r = new Res(); r.Name = sn == null ? nn : Marshal.StringToHGlobalUni(sn); r.StrName = sn; r.Lang = lang;
                groups.Add(r);
                return true;
            }, IntPtr.Zero);
        }
        FreeLibrary(lib);
        if (groups.Count == 0) { Console.WriteLine("el .exe no tiene ícono; no hay nada que reemplazar"); return 1; }

        // 2) escribir las imágenes y el nuevo grupo
        IntPtr hu = BeginUpdateResource(exe, false);
        if (hu == IntPtr.Zero) { Console.WriteLine("no se pudo abrir para actualizar (¿está en uso?)"); return 1; }
        bool ok = true;
        foreach (Res g in groups)
        {
            MemoryStream ms = new MemoryStream();
            BinaryWriter w = new BinaryWriter(ms);
            w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)count);
            for (int i = 0; i < count; i++)
            {
                int e = 6 + 16 * i;
                int size = (int)BitConverter.ToUInt32(ico, e + 8);
                int off = (int)BitConverter.ToUInt32(ico, e + 12);
                byte[] img = new byte[size];
                Array.Copy(ico, off, img, 0, size);
                ushort id = (ushort)(2000 + i);
                ok &= UpdateResource(hu, (IntPtr)RT_ICON, (IntPtr)id, g.Lang, img, (uint)img.Length);
                w.Write(ico[e]); w.Write(ico[e + 1]); w.Write(ico[e + 2]); w.Write((byte)0);
                w.Write((ushort)1); w.Write((ushort)32); w.Write((uint)size); w.Write(id);
            }
            w.Flush();
            byte[] grp = ms.ToArray();
            ok &= UpdateResource(hu, (IntPtr)RT_GROUP_ICON, g.Name, g.Lang, grp, (uint)grp.Length);
        }
        ok &= EndUpdateResource(hu, !ok);
        Console.WriteLine(ok ? "ícono actualizado (" + groups.Count + " grupo(s))" : "ERROR al actualizar el ícono");
        return ok ? 0 : 1;
    }
}
