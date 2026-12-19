document.querySelectorAll("[data-copiar]").forEach(boton => {
  const texto = boton.textContent;
  boton.addEventListener("click", async () => {
    const campo = document.getElementById(boton.dataset.copiar);
    try {
      await navigator.clipboard.writeText(campo.value);
      boton.textContent = "Copiado";
    } catch {
      campo.focus();
      campo.select();
      boton.textContent = "Texto seleccionado";
    }
    document.getElementById("estado").textContent = boton.textContent;
    setTimeout(() => { boton.textContent = texto; }, 2500);
  });
});
