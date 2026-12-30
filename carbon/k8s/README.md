# Kubernetes manifests

These files describe how your app runs on a cluster. `carbon8 deploy <env> -mode k8s` (or `k8s-ha`) creates the servers and applies them for you.

The full guide is [Deployment](../content/docs/deployment.mdx), which your app shows at `/docs/deployment`. It covers what a deploy creates, scaling, backups and failover.

## What is here

```
k8s/
├── base/        # Everything a deploy applies: the app, database, Redis,
│                # Traefik, backups, image registry and cluster autoscaler
├── infra/       # Certificate issuers and Traefik's own resource types
├── overlays/    # An example overlay on top of base (no deploy applies it)
└── flux/        # What Flux applies when GitOps is set up
```

## Changing a manifest

Edit the file under `base/`, then deploy again:

```bash
carbon8 deploy prod
```

Don't run `kubectl apply -k` on these folders. The deploy fills in values such as the domain, the image and the storage class first, and `kubectl` would apply the placeholders instead. The deploy also creates the Secrets, from your `.env`.

With GitOps set up, a push to `main` applies `base/` once its build is green. See [flux/README.md](flux/README.md).

## Looking at the cluster

`carbon8 shell` opens a terminal where `kubectl` already points at the environment:

```bash
carbon8 shell prod

kubectl get pods -n carbon8
kubectl describe pod <pod-name> -n carbon8
kubectl logs <pod-name> -n carbon8
```

`carbon8 status` shows the health of every environment, and `carbon8 diagnose prod` collects a report when something is wrong.

## Scaling

- **The app** runs as 2 to 10 copies. `base/app/hpa.yaml` sets those numbers, and the CPU and memory use at which copies are added.
- **Worker servers**: one, and up to two more while the copies don't fit. The cluster autoscaler adds and removes them.
- **Server sizes** change with `carbon8 scale prod`.
